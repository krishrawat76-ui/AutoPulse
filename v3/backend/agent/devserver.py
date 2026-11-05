"""A stand-in dashboard API for the chat, with no vehicle and no trained models: fixture frames over /api/ws/live once a
second, plus the agent routes. For building and testing the chat drawer, and for trying the real model on the laptop
without pairing a car.

    python -m backend.agent.devserver                       # mock model (no Ollama needed), healthy car, port 8000
    python -m backend.agent.devserver --kind puncture --ollama
    curl -X POST localhost:8000/api/dev/kind -H 'Content-Type: application/json' -d '{"kind": "knock"}'

Then `npm run dev` in frontend/ and open http://localhost:5173/dashboard. Kinds: healthy, knock, puncture, low_tyre, off.
"""
import argparse
import asyncio
import json
import os

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from pydantic import BaseModel

from . import fixtures as F
from .events import EventLog
from .llm import MockLLM, OllamaClient
from .route import make_router


class Kind(BaseModel):
    kind: str


def build(kind="healthy", llm=None):
    app = FastAPI(title="AutoPulse agent dev server")
    cur = {"kind": kind, "seq": 0}
    events = EventLog()
    history = list(F.history(kind))

    def latest():
        return F.frame(cur["kind"], cur["seq"])

    agent = make_router(lambda: (latest(), history, events), llm=llm)
    app.include_router(agent)

    @app.post("/api/dev/kind")
    def set_kind(k: Kind):
        if k.kind not in F.KINDS:
            return {"error": f"kind must be one of {F.KINDS}"}
        cur["kind"], cur["seq"] = k.kind, 0
        history[:] = F.history(k.kind)
        events.observe(latest())
        return {"kind": k.kind}

    @app.post("/api/serviced")
    def serviced():
        events.serviced()
        return {"ok": True}

    @app.get("/api/health")
    def health():
        return {"ok": True}

    @app.websocket("/api/ws/live")
    async def live(ws: WebSocket):
        await ws.accept()
        f = latest()
        await ws.send_text(json.dumps({"type": "hello", "link": f["link"], "history": history, "latest": f}))
        try:
            while True:
                await asyncio.sleep(1)
                cur["seq"] += 1
                f = latest()
                history.append(f["row"])
                del history[:-900]
                events.observe(f)
                await ws.send_text(json.dumps(f))
        except (WebSocketDisconnect, RuntimeError):
            pass

    @app.on_event("startup")
    async def warm():
        events.observe(latest())
        agent.client.warm()

    app.state.cur = cur
    return app


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--kind", default="healthy", choices=F.KINDS)
    p.add_argument("--ollama", action="store_true", help="use the local Ollama model instead of the mock")
    p.add_argument("--port", type=int, default=int(os.environ.get("AUTOPULSE_API_PORT", 8000)))
    a = p.parse_args()
    import uvicorn
    uvicorn.run(build(a.kind, OllamaClient() if a.ollama else MockLLM()), host="127.0.0.1", port=a.port, log_level="warning")


if __name__ == "__main__":
    main()
