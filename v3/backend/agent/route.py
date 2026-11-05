"""POST /api/agent (spec 5I §1): one question in, server-sent events out.

Request:  {"messages": [{"role", "content"}], "context": {"tab", "view", "car_id", "theme", "acked": [...]}}  (last ≤ 12 turns)
Response: text/event-stream; each event is `event: <name>` + `data: <json>` (loop.py lists them), ending with `done`.
          503 {"code": "model_unavailable"} when Ollama isn't running or the model isn't pulled: the frontend falls back.
          429 {"code": "rate_limited"} past 30 questions a minute from one browser session.
A new question from the same session cancels the one still running (its stream ends with `cancelled`).
The session is the `X-Agent-Session` header (the chat sends one per browser tab), else the client's address.
"""
import asyncio
import json
import time
from collections import defaultdict, deque

from fastapi import APIRouter, Header, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from . import loop
from .llm import default_client
from .tools import AgentState

RATE_PER_MIN = 30


class Message(BaseModel):
    role: str
    content: str = ""


class AgentRequest(BaseModel):
    messages: list[Message] = Field(default_factory=list)
    context: dict = Field(default_factory=dict)


def sse(event):
    name = event.get("event", "message")
    data = {k: v for k, v in event.items() if k != "event"}
    return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def make_router(get_state, llm=None, rate_per_min=RATE_PER_MIN, deadline_s=loop.DEADLINE_S):
    """`get_state()` -> (latest frame, history rows, EventLog). `llm` defaults to Ollama (or the mock with
    AUTOPULSE_AGENT_MOCK=1)."""
    router = APIRouter()
    client = llm or default_client()
    hits = defaultdict(deque)               # session -> times of recent questions
    running = {}                            # session -> asyncio.Event that cancels its question

    @router.post("/api/agent")
    async def agent(body: AgentRequest, request: Request, x_agent_session: str | None = Header(default=None)):
        session = (x_agent_session or (request.client.host if request.client else "anon"))[:80]
        now = time.monotonic()
        q = hits[session]
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= rate_per_min:
            return JSONResponse({"code": "rate_limited", "message": "Too many questions in a minute. Wait a moment."}, status_code=429)
        users = [m for m in body.messages if m.role == "user" and m.content.strip()]
        if not users:
            return JSONResponse({"code": "no_question", "message": "Send at least one user message."}, status_code=422)
        if not await client.available():
            return JSONResponse({"code": "model_unavailable",
                                 "message": "The local model isn't running. Start Ollama and pull the model (docs/5i/AGENT.md)."},
                                status_code=503)
        q.append(now)
        if session in running:              # one question in flight per session: the new one wins
            running[session].set()
        cancel = asyncio.Event()
        running[session] = cancel
        latest, history, events = get_state()
        ctx = dict(body.context or {})
        state = AgentState(latest, list(history or []), events, ctx, time.time())
        msgs = [m.model_dump() for m in body.messages][-loop.MAX_TURNS:]

        async def stream():
            gen = loop.run(client, state, users[-1].content.strip(), msgs, deadline_s=deadline_s)
            try:
                async for event in gen:
                    if cancel.is_set():
                        yield sse({"event": "cancelled"})
                        return
                    if await request.is_disconnected():
                        return
                    yield sse(event)
            finally:
                await gen.aclose()
                if running.get(session) is cancel:
                    del running[session]

        return StreamingResponse(stream(), media_type="text/event-stream",
                                 headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    @router.get("/api/agent/status")
    async def status():
        ok = await client.available()
        return {"available": ok, "model": getattr(client, "model", client.name), "backend": client.name}

    router.client = client
    return router
