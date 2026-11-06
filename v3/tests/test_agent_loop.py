"""Spec 5I §1: the agent loop and the /api/agent route, with scripted and mock models (no Ollama here).
Limits: at most 3 tool rounds, 20 s per question; number check regenerates once then falls back to a template;
Ollama not running -> 503 with a clear code; 30 questions a minute; a new question cancels the old one."""
import asyncio
import json
import time

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.agent import fixtures as F
from backend.agent import loop
from backend.agent.events import EventLog
from backend.agent.llm import MockLLM, ModelUnavailable, OllamaClient, ScriptedLLM
from backend.agent.route import make_router
from backend.agent.tools import AgentState


@pytest.fixture(autouse=True)
def no_log(tmp_path, monkeypatch):
    monkeypatch.setattr(loop, "LOG_PATH", tmp_path / "agent.jsonl")


def state(kind="healthy", **ctx):
    return AgentState(F.frame(kind), F.history(kind), EventLog(), ctx, time.time())


def collect(llm, question, kind="healthy", **kw):
    async def go():
        return [e async for e in loop.run(llm, state(kind), question, **kw)]
    return asyncio.run(go())


def text_of(events):
    out = ""
    for e in events:
        if e["event"] == "reset":
            out = ""
        elif e["event"] == "text":
            out += e["delta"]
    return out


def done(events):
    assert events[-1]["event"] == "done"
    return events[-1]


DONE = {"done": True, "eval_count": 10, "eval_duration_ns": 500_000_000}


# ------------------------------------------------------------------ the loop
def test_plain_answer_streams_by_sentence():
    llm = ScriptedLLM([[{"delta": "Yes, it looks fine. "}, {"delta": "The health score is 96."}, DONE]])
    ev = collect(llm, "Is my car OK?")
    assert ev[0]["event"] == "meta" and ev[0]["intent"] == "health"
    chips = [e for e in ev if e["event"] == "tool"]
    assert {c["name"] for c in chips} >= {"get_status", "get_alarms"}
    assert {c["status"] for c in chips} == {"running", "done"}
    assert [e["delta"] for e in ev if e["event"] == "text"] == ["Yes, it looks fine. ", "The health score is 96."]
    d = done(ev)
    assert d["source"] == "model" and d["tokens_per_s"] == 20.0 and d["rounds"] == 0
    assert "Snapshot of the car right now" in llm.calls[0]["messages"][0]["content"]


def test_stops_after_three_tool_rounds():
    always_tools = [{"tool_calls": [{"name": "get_sensor", "arguments": {"name": "coolant"}}]}, DONE]
    llm = ScriptedLLM([always_tools, always_tools, always_tools, [{"delta": "Coolant is normal."}, DONE]])
    ev = collect(llm, "Tell me everything about the coolant")
    d = done(ev)
    assert d["rounds"] == 3
    assert len(llm.calls) == 4 and llm.calls[3]["tools"] == []           # the 4th call gets no tools: it must answer
    assert all(c["tools"] for c in llm.calls[:3])
    assert text_of(ev) == "Coolant is normal."


def test_model_that_keeps_asking_for_tools_still_ends():
    always_tools = [{"tool_calls": [{"name": "get_status", "arguments": {}}]}, DONE]
    llm = ScriptedLLM([always_tools])                                      # never answers
    ev = collect(llm, "Is my car OK?")
    assert done(ev)["rounds"] <= 3 and done(ev)["source"] == "template"
    assert "health score is 96" in text_of(ev)


def test_tool_round_runs_tools_and_emits_actions():
    llm = ScriptedLLM([[{"tool_calls": [{"name": "open_view", "arguments": {"tab": "signature_lab", "view": "speed map"}}]}, DONE],
                       [{"delta": "I've opened the Speed map."}, DONE]])
    ev = collect(llm, "Hmm, where does it get noisy?")
    acts = [e for e in ev if e["event"] == "action"]
    assert acts and acts[-1]["type"] == "open_view" and acts[-1]["view"] == "speed_map"
    assert any(m["role"] == "tool" for m in llm.calls[1]["messages"])


def test_deadline_20s():
    slow = ScriptedLLM([[{"delta": "Thinking"}, {"delta": " about it"}, DONE]], delay=0.5)
    t = time.monotonic()
    ev = collect(slow, "Is my car OK?", deadline_s=0.3)
    assert time.monotonic() - t < 2
    d = done(ev)
    assert d["source"] == "template" and "health score is 96" in text_of(ev)
    assert loop.DEADLINE_S == 20.0 and loop.MAX_ROUNDS == 3


def test_deadline_keeps_what_was_said():
    llm = ScriptedLLM([[{"delta": "It looks fine. "}, {"delta": "And"}, {"delta": " more"}, DONE]], delay=0.2)
    ev = collect(llm, "Is my car OK?", deadline_s=0.5)
    assert done(ev)["source"] == "model_partial" and text_of(ev) == "It looks fine. "


def test_number_check_regenerates_then_answers():
    llm = ScriptedLLM([[{"delta": "Your coolant is at 140 °C. "}, DONE],
                       [{"delta": "The health score is 96."}, DONE]])
    ev = collect(llm, "Is my car OK?")
    assert {"event": "reset", "reason": "number_check"} in ev
    assert "140" not in "".join(e.get("delta", "") for e in ev if e["event"] == "text")    # never shown
    assert text_of(ev) == "The health score is 96." and done(ev)["source"] == "model"
    assert "140" in llm.calls[1]["messages"][0]["content"]                                 # the correction note


def test_number_check_twice_falls_back_to_template():
    llm = ScriptedLLM([[{"delta": "The tyre is at 21 psi. "}, DONE]])                      # invents twice
    ev = collect(llm, "Is it safe to keep driving?", kind="puncture")
    assert done(ev)["source"] == "template" and len(llm.calls) == 2
    t = text_of(ev)
    assert "21" not in t and "Slow down. Stop safely." in t and "mechanic" in t


def test_model_error_mid_stream_falls_back():
    class Broken(ScriptedLLM):
        async def stream(self, *a, **k):
            yield {"delta": "Hold on"}
            raise ModelUnavailable("connection reset")
    ev = collect(Broken([[]]), "Is my car OK?")
    assert done(ev)["source"] == "template" and "health score is 96" in text_of(ev)


def test_acknowledge_only_offers_a_button():
    ev = collect(MockLLM(delay=0), "Acknowledge the alarm", kind="puncture")
    acts = [e for e in ev if e["event"] == "action"]
    assert [a["type"] for a in acts] == ["confirm_acknowledge"]
    assert "Press the Acknowledge button" in text_of(ev)


def test_offtopic_declines_without_tools():
    llm = ScriptedLLM([[{"delta": "Sorry, I can only help with this car."}, DONE]])
    ev = collect(llm, "Write me a poem about the sea")
    assert llm.calls[0]["tools"] == [] and not [e for e in ev if e["event"] == "tool"]


def test_hindi_question_gets_hindi_instruction():
    llm = ScriptedLLM([[{"delta": "हाँ, सब ठीक है।"}, DONE]])
    ev = collect(llm, "मेरी गाड़ी ठीक है?")
    assert ev[0]["language"] == "hi" and "reply in Hindi" in llm.calls[0]["messages"][0]["content"]
    assert text_of(ev) == "हाँ, सब ठीक है।"


@pytest.mark.parametrize("q,kind", [
    ("Is my car OK?", "healthy"), ("What does the Speed map show?", "healthy"),
    ("What should I check before a long drive?", "healthy"), ("What does this alarm mean?", "knock"),
    ("Is it safe to keep driving?", "puncture"), ("Show me where the problem is.", "puncture"),
    ("Why is the engine orange?", "knock"), ("What does 2.4 out of 3.5 mean?", "healthy"),
    ("What happened in the last 15 minutes?", "knock"), ("Acknowledge the alarm", "low_tyre"),
])
def test_mock_answers_every_starter_with_checked_numbers(q, kind):
    ev = collect(MockLLM(delay=0), q, kind=kind)
    t = text_of(ev)
    assert t and len(t.split()) <= 90
    assert done(ev)["source"] == "model"                     # the template passes its own number check
    assert "definitely safe" not in t.lower()


def test_log_line(tmp_path):
    collect(ScriptedLLM([[{"delta": "Fine."}, DONE]]), "Is my car OK?")
    line = json.loads(loop.LOG_PATH.read_text().strip().splitlines()[-1])
    assert set(line) >= {"question", "tools", "latency_ms", "tokens_per_s", "prompt_version", "model"}


# ------------------------------------------------------------------ the route
def app_with(llm, kind="healthy", **kw):
    app = FastAPI()
    app.include_router(make_router(lambda: (F.frame(kind), F.history(kind), EventLog()), llm=llm, **kw))
    return TestClient(app)


def sse_events(text):
    out = []
    for block in text.strip().split("\n\n"):
        lines = dict(l.split(": ", 1) for l in block.splitlines())
        out.append({"event": lines["event"], **json.loads(lines["data"])})
    return out


ASK = {"messages": [{"role": "user", "content": "Is my car OK?"}], "context": {"tab": "cockpit"}}


def test_route_streams_sse():
    c = app_with(MockLLM(delay=0))
    r = c.post("/api/agent", json=ASK)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/event-stream")
    ev = sse_events(r.text)
    assert ev[0]["event"] == "meta" and ev[-1]["event"] == "done"
    assert "health score is 96" in text_of(ev)


def test_route_503_when_model_unavailable():
    r = app_with(ScriptedLLM([[]], available=False)).post("/api/agent", json=ASK)
    assert r.status_code == 503 and r.json()["code"] == "model_unavailable"


def test_ollama_not_running_is_unavailable():
    client = OllamaClient(url="http://127.0.0.1:9")                       # nothing listens on the discard port
    assert asyncio.run(client.available()) is False
    r = app_with(client).post("/api/agent", json=ASK)
    assert r.status_code == 503 and r.json()["code"] == "model_unavailable"
    s = app_with(client).get("/api/agent/status").json()
    assert s["available"] is False and s["backend"] == "ollama"


def test_route_needs_a_question():
    r = app_with(MockLLM(delay=0)).post("/api/agent", json={"messages": [{"role": "user", "content": "  "}]})
    assert r.status_code == 422 and r.json()["code"] == "no_question"


def test_route_rate_limit():
    c = app_with(MockLLM(delay=0), rate_per_min=3)
    h = {"X-Agent-Session": "tab-1"}
    codes = [c.post("/api/agent", json=ASK, headers=h).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]
    assert c.post("/api/agent", json=ASK, headers=h).json()["code"] == "rate_limited"
    assert c.post("/api/agent", json=ASK, headers={"X-Agent-Session": "tab-2"}).status_code == 200


def test_new_question_cancels_the_old_one():
    async def go():
        router = make_router(lambda: (F.frame("healthy"), F.history("healthy"), EventLog()),
                             llm=ScriptedLLM([[{"delta": "One. "}, {"delta": "Two. "}, {"delta": "Three. "}, DONE]], delay=0.05))
        endpoint = next(r.endpoint for r in router.routes if r.path == "/api/agent" and "POST" in r.methods)

        class Req:
            client = None
            async def is_disconnected(self):
                return False

        from backend.agent.route import AgentRequest
        body = AgentRequest(**ASK)
        first = await endpoint(body, Req(), x_agent_session="s")
        it = first.body_iterator
        got = [await it.__anext__()]                                   # meta
        await endpoint(body, Req(), x_agent_session="s")                 # a new question from the same session
        async for chunk in it:
            got.append(chunk)
        return "".join(got)
    out = asyncio.run(go())
    assert "event: cancelled" in out and "event: done" not in out


def test_ollama_uses_the_first_supported_model_that_is_pulled(monkeypatch):
    monkeypatch.delenv("AUTOPULSE_AGENT_MODEL", raising=False)
    tags = lambda *names: {"models": [{"name": n, "model": n} for n in names]}
    c = OllamaClient()
    assert c._pick(tags("qwen3:4b-instruct", "nomic-embed-text:latest")) and c.model == "qwen3:4b-instruct"
    c = OllamaClient()
    assert c._pick(tags("qwen3:4b-instruct", "qwen2.5:3b-instruct")) and c.model == "qwen2.5:3b-instruct", "the list's order wins"
    assert not OllamaClient()._pick(tags("nomic-embed-text:latest")), "no supported model: unavailable (the offline answers)"
    pinned = OllamaClient(model="llama3.1:8b")
    assert not pinned._pick(tags("qwen3:4b-instruct")) and pinned.model == "llama3.1:8b", "a named model is the only one used"
    monkeypatch.setenv("AUTOPULSE_AGENT_MODEL", "qwen2.5:7b-instruct")
    assert not OllamaClient()._pick(tags("qwen3:4b-instruct")), "AUTOPULSE_AGENT_MODEL pins it too"
