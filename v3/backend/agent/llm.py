"""The model behind the agent (spec 5I §0): a local Ollama model, or a stand-in.

Every client has one shape:
    await client.available()                               -> bool (cheap; cached a few seconds)
    async for chunk in client.stream(messages, tools, opts):
        {"delta": "text"}            some answer text
        {"tool_calls": [{"name", "arguments"}]}             the model wants tools
        {"done": True, "eval_count": n, "eval_duration_ns": t}   end (token stats when the model gives them)

OllamaClient talks to http://localhost:11434/api/chat with tool calling, streaming, num_predict ~200 and temperature
0.2. It needs Ollama running on the laptop; this build was written without one, so it is marked TODO(local) where it
must be checked against the real server (see docs/5i/AGENT.md: `python -m backend.agent.check`).
MockLLM writes the template answer from the data the loop already looked up: the whole pipeline (route, tools,
streaming, number check, UI) runs without a model. ScriptedLLM replays fixed chunks for the tests.
"""
import asyncio
import json
import os
import threading
import time
import urllib.error
import urllib.request

AGENT_MODEL = os.environ.get("AUTOPULSE_AGENT_MODEL", "qwen2.5:7b-instruct")
# Without AUTOPULSE_AGENT_MODEL, the first of these that is pulled is used: a laptop with only a smaller model pulled
# (docs/5i/AGENT.md's alternatives) still gets model answers instead of "the local model isn't running".
MODEL_CHOICES = ("qwen2.5:7b-instruct", "qwen2.5:3b-instruct", "qwen3:4b-instruct", "llama3.1:8b")
OLLAMA_URL = os.environ.get("AUTOPULSE_OLLAMA_URL", "http://localhost:11434")
KEEP_ALIVE = os.environ.get("AUTOPULSE_AGENT_KEEP_ALIVE", "4h")
OPTIONS = {"num_predict": 200, "temperature": 0.2}


class ModelUnavailable(RuntimeError):
    """Ollama is not running, or the model is not pulled: the route answers 503 and the frontend falls back."""


class OllamaClient:
    name = "ollama"

    def __init__(self, model=None, url=OLLAMA_URL, keep_alive=KEEP_ALIVE, choices=MODEL_CHOICES):
        # a model named here or in AUTOPULSE_AGENT_MODEL is the only one used; otherwise the first of `choices` pulled
        self.pinned = model is not None or "AUTOPULSE_AGENT_MODEL" in os.environ
        self.model, self.url, self.keep_alive = model or AGENT_MODEL, url.rstrip("/"), keep_alive
        self.choices = (self.model,) if self.pinned else tuple(choices)
        self._checked, self._ok = 0.0, False

    def _get(self, path, timeout=1.5):
        with urllib.request.urlopen(f"{self.url}{path}", timeout=timeout) as r:
            return json.loads(r.read() or b"{}")

    async def available(self):
        """Ollama answers and has the model pulled. Cached for 10 s so a burst of questions costs one check."""
        if time.monotonic() - self._checked < 10:
            return self._ok
        try:
            tags = await asyncio.to_thread(self._get, "/api/tags")
            self._ok = self._pick(tags)
        except (urllib.error.URLError, OSError, ValueError):
            self._ok = False
        self._checked = time.monotonic()
        return self._ok

    def _pick(self, tags):
        """Use the first pulled model of `choices` (just the pinned one when there is one). False when none is pulled."""
        names = {m.get("name") for m in tags.get("models", [])} | {m.get("model") for m in tags.get("models", [])}
        for want in self.choices:
            if want in names or f"{want}:latest" in names:
                self.model = want
                return True
        return False

    def warm(self):
        """Load the model in the background when the backend starts (keep_alive of a few hours), so the first question
        isn't slow. Silent if Ollama isn't there.  TODO(local): confirm the first question after a cold start is fast."""
        def go():
            try:
                if not self._pick(self._get("/api/tags")):           # load the model that will answer, not a missing one
                    return
                body = json.dumps({"model": self.model, "messages": [], "keep_alive": self.keep_alive}).encode()
                req = urllib.request.Request(f"{self.url}/api/chat", data=body, headers={"Content-Type": "application/json"})
                urllib.request.urlopen(req, timeout=120).read()
            except (urllib.error.URLError, OSError, ValueError):
                pass
        threading.Thread(target=go, daemon=True).start()

    async def stream(self, messages, tools=None, options=None, hint=None):
        """Stream one model turn.

        TODO(local): this is the real Ollama call. It follows Ollama's /api/chat (stream: true, tools, options, keep_alive):
        each line is a JSON object; `message.content` carries text deltas, `message.tool_calls` the tool calls
        ([{"function": {"name", "arguments": {...}}}]) and the last line has `done: true` with eval_count / eval_duration.
        It has not run against a live Ollama yet: check it with `python -m backend.agent.check` on the laptop.
        """
        body = {"model": self.model, "messages": messages, "stream": True, "keep_alive": self.keep_alive,
                "options": {**OPTIONS, **(options or {})}}
        if tools:
            body["tools"] = tools
        queue: asyncio.Queue = asyncio.Queue()
        loop = asyncio.get_running_loop()
        stop = threading.Event()

        def pump():
            try:
                req = urllib.request.Request(f"{self.url}/api/chat", data=json.dumps(body).encode(),
                                             headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=30) as r:
                    for line in r:
                        if stop.is_set():
                            break
                        if line.strip():
                            loop.call_soon_threadsafe(queue.put_nowait, json.loads(line))
            except (urllib.error.URLError, OSError, ValueError) as e:
                loop.call_soon_threadsafe(queue.put_nowait, {"__error__": str(e)})
            loop.call_soon_threadsafe(queue.put_nowait, None)

        threading.Thread(target=pump, daemon=True).start()
        try:
            while (msg := await queue.get()) is not None:
                if "__error__" in msg:
                    raise ModelUnavailable(msg["__error__"])
                m = msg.get("message") or {}
                if m.get("content"):
                    yield {"delta": m["content"]}
                if m.get("tool_calls"):
                    calls = []
                    for c in m["tool_calls"]:
                        fn = c.get("function", {})
                        args = fn.get("arguments", {})
                        if isinstance(args, str):            # some models send arguments as a JSON string
                            try:
                                args = json.loads(args)
                            except ValueError:
                                args = {}
                        calls.append({"name": fn.get("name", ""), "arguments": args})
                    yield {"tool_calls": calls}
                if msg.get("done"):
                    yield {"done": True, "eval_count": msg.get("eval_count"), "eval_duration_ns": msg.get("eval_duration")}
        finally:
            stop.set()


class MockLLM:
    """No model: words the answer with the template from what the loop already looked up (the `hint`), streamed in
    small pieces like a model would. Never asks for tools (the fast path has run them). AUTOPULSE_AGENT_MOCK=1 uses it."""
    name = "mock"

    def __init__(self, delay=0.02):
        self.delay = delay

    async def available(self):
        return True

    def _pick(self, tags):
        """Use the first pulled model of `choices` (just the pinned one when there is one). False when none is pulled."""
        names = {m.get("name") for m in tags.get("models", [])} | {m.get("model") for m in tags.get("models", [])}
        for want in self.choices:
            if want in names or f"{want}:latest" in names:
                self.model = want
                return True
        return False

    def warm(self):
        pass

    async def stream(self, messages, tools=None, options=None, hint=None):
        from .templates import template_answer
        text = template_answer(hint["route"], hint["results"], hint.get("question", "")) if hint else "Hello."
        words = text.split(" ")
        for i in range(0, len(words), 3):
            await asyncio.sleep(self.delay)
            yield {"delta": " ".join(words[i:i + 3]) + (" " if i + 3 < len(words) else "")}
        yield {"done": True, "eval_count": len(words), "eval_duration_ns": int(self.delay * 1e9 * max(1, len(words) / 3))}


class ScriptedLLM:
    """Tests: replays one list of chunks per call, in order (the last list repeats). Records what it was sent."""
    name = "scripted"

    def __init__(self, turns, delay=0.0, available=True):
        self.turns, self.delay, self.ok, self.calls = list(turns), delay, available, []

    async def available(self):
        return self.ok

    def _pick(self, tags):
        """Use the first pulled model of `choices` (just the pinned one when there is one). False when none is pulled."""
        names = {m.get("name") for m in tags.get("models", [])} | {m.get("model") for m in tags.get("models", [])}
        for want in self.choices:
            if want in names or f"{want}:latest" in names:
                self.model = want
                return True
        return False

    def warm(self):
        pass

    async def stream(self, messages, tools=None, options=None, hint=None):
        self.calls.append({"messages": messages, "tools": [t["function"]["name"] for t in tools or []]})
        turn = self.turns[min(len(self.calls) - 1, len(self.turns) - 1)]
        for chunk in turn:
            if self.delay:
                await asyncio.sleep(self.delay)
            yield chunk


def default_client():
    return MockLLM() if os.environ.get("AUTOPULSE_AGENT_MOCK") == "1" else OllamaClient()
