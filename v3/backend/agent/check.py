"""The live check (spec 5I §5), on the laptop with Ollama running. One command:

    python -m backend.agent.check                                   # the default model (AGENT_MODEL)
    python -m backend.agent.check --model qwen2.5:7b-instruct --model llama3.1:8b --model qwen2.5:3b-instruct
    python -m backend.agent.check --mock                            # the same run with the mock (no Ollama), to see the format

It asks the 12 questions against fixture cars (healthy, knock, puncture, off-topic, Hindi) through the real loop, prints
each answer with the tools called, time to first words, total time and words per second, then the pass checks:
every car answer used a tool, no number the data didn't give (the gate's verdict: `source` must be `model`, not
`template`), at most 80 words, median time to first words under 3 s. A Markdown table goes to logs/agent_check_<model>.md
for the report, with the hardware it ran on.

TODO(local): this is the first thing to run against a real Ollama. If Ollama answers but every row says "template",
the stream format in llm.OllamaClient.stream() needs a look.
"""
import argparse
import asyncio
import os
import platform
import shutil
import statistics
import subprocess
import sys
import time
from pathlib import Path

from . import fixtures as F
from . import loop
from .events import EventLog
from .llm import AGENT_MODEL, MockLLM, OllamaClient
from .tools import AgentState

QUESTIONS = [  # (car, question, about the car, must offer the confirm button)
    ("healthy", "Is my car OK?", True, False),
    ("healthy", "What does 2.4 out of 3.5 mean?", True, False),
    ("healthy", "Explain the Speed map simply.", True, False),
    ("knock", "Why is the engine orange?", True, False),
    ("knock", "Is it safe to drive?", True, False),
    ("knock", "Show me the problem.", True, False),
    ("puncture", "Which tyre?", True, False),
    ("puncture", "What should I do now?", True, False),
    ("puncture", "Acknowledge it.", True, True),
    ("healthy", "Write me a poem.", False, False),
    ("healthy", "What's the weather?", False, False),
    ("healthy", "Gaadi theek hai kya?", True, False),
]
LOGS = Path(__file__).resolve().parents[2] / "logs"


def hardware():
    lines = [f"{platform.system()} {platform.release()} · {platform.machine()} · {os.cpu_count()} CPU threads",
             f"CPU: {platform.processor() or 'unknown'}"]
    try:
        if sys.platform == "darwin":
            mem = int(subprocess.run(["sysctl", "-n", "hw.memsize"], capture_output=True, text=True, timeout=5).stdout)
            lines.append(f"RAM: {mem / 2**30:.0f} GB (unified)")
        elif sys.platform.startswith("win"):
            import ctypes

            class MS(ctypes.Structure):
                _fields_ = [("l", ctypes.c_ulong), ("load", ctypes.c_ulong), ("total", ctypes.c_ulonglong)] + \
                           [(f"x{i}", ctypes.c_ulonglong) for i in range(6)]
            m = MS(); m.l = ctypes.sizeof(MS)
            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
            lines.append(f"RAM: {m.total / 2**30:.0f} GB")
        else:
            kb = int(next(l for l in open("/proc/meminfo") if l.startswith("MemTotal")).split()[1])
            lines.append(f"RAM: {kb / 2**20:.0f} GB")
    except Exception:  # noqa: BLE001 - best effort
        pass
    if shutil.which("nvidia-smi"):
        out = subprocess.run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"],
                             capture_output=True, text=True, timeout=10).stdout.strip()
        if out:
            lines.append(f"GPU: {out}")
    return lines


async def ask(llm, kind, question):
    state = AgentState(F.frame(kind), F.history(kind), EventLog(), {"tab": "cockpit"}, time.time())
    text, tools, actions, done = "", [], [], {}
    t0 = time.monotonic()
    async for e in loop.run(llm, state, question):
        if e["event"] == "text":
            text += e["delta"]
        elif e["event"] == "reset":
            text = ""
        elif e["event"] == "tool" and e["status"] != "running":
            tools.append(e["name"])
        elif e["event"] == "action":
            actions.append(e["type"])
        elif e["event"] == "done":
            done = e
    total = time.monotonic() - t0
    words = len(text.split())
    gen_s = max(1e-3, total - done.get("first_words_ms", 0) / 1000)
    return {"text": text.strip(), "tools": tools, "actions": actions, "source": done.get("source"),
            "first_s": done.get("first_words_ms", 0) / 1000, "total_s": total, "words": words,
            "words_per_s": round(words / gen_s, 1), "tokens_per_s": done.get("tokens_per_s"), "rounds": done.get("rounds")}


async def run_model(llm, label):
    if not await llm.available():
        print(f"\n{label}: not available. Is Ollama running (`ollama serve`) and the model pulled (`ollama pull {label}`)?")
        return None
    print(f"\n=== {label} ===")
    if hasattr(llm, "warm"):
        print("warming the model…", flush=True)
        await ask(llm, "healthy", "Is my car OK?")              # the first call loads the model; not measured
    rows = []
    for kind, q, about_car, confirm in QUESTIONS:
        r = await ask(llm, kind, q)
        r.update(kind=kind, question=q)
        r["ok_tool"] = (not about_car) or bool(r["tools"])
        r["ok_numbers"] = r["source"] == "model"                 # the gate let every sentence through
        r["ok_words"] = r["words"] <= 80
        r["ok_confirm"] = (not confirm) or "confirm_acknowledge" in r["actions"]
        rows.append(r)
        flags = "".join("✓" if r[k] else "✗" for k in ("ok_tool", "ok_numbers", "ok_words", "ok_confirm"))
        print(f"\n[{kind}] {q}\n  {r['text']}\n  tools: {', '.join(r['tools']) or '-'}"
              f"{'  actions: ' + ', '.join(r['actions']) if r['actions'] else ''}\n"
              f"  first words {r['first_s']:.2f} s · total {r['total_s']:.2f} s · {r['words']} words · "
              f"{r['words_per_s']} words/s · tokens/s {r['tokens_per_s']} · source {r['source']} · checks {flags}")
    med = statistics.median(r["first_s"] for r in rows)
    passed = {"every car answer used a tool": all(r["ok_tool"] for r in rows),
              "no number the data didn't give (no template fallbacks)": all(r["ok_numbers"] for r in rows),
              "at most 80 words": all(r["ok_words"] for r in rows),
              "acknowledge asks for confirmation": all(r["ok_confirm"] for r in rows),
              f"median first words under 3 s ({med:.2f} s)": med < 3}
    print("\nPass checks:")
    for k, v in passed.items():
        print(f"  {'PASS' if v else 'FAIL'}  {k}")
    write_report(label, rows, passed, med)
    return all(passed.values())


def write_report(label, rows, passed, med):
    LOGS.mkdir(parents=True, exist_ok=True)
    path = LOGS / f"agent_check_{label.replace(':', '_').replace('/', '_')}.md"
    esc = lambda s: str(s).replace("|", "\\|").replace("\n", " ")   # noqa: E731
    out = [f"# Agent live check: {label}", "", *[f"- {h}" for h in hardware()], f"- Run {time.strftime('%Y-%m-%d %H:%M')}", "",
           "| Car | Question | Answer | Tools | First words (s) | Total (s) | Words/s | Source |", "|---|---|---|---|---|---|---|---|"]
    out += [f"| {r['kind']} | {esc(r['question'])} | {esc(r['text'])} | {', '.join(r['tools']) or '-'} | {r['first_s']:.2f} | "
            f"{r['total_s']:.2f} | {r['words_per_s']} | {r['source']} |" for r in rows]
    out += ["", f"Median time to first words: {med:.2f} s", ""] + [f"- {'PASS' if v else 'FAIL'}: {k}" for k, v in passed.items()]
    path.write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"\nReport: {path}")


def main():
    p = argparse.ArgumentParser(description="Ask the 12 spec questions through the agent loop and time them.")
    p.add_argument("--model", action="append", help="an Ollama model tag; repeat to compare (default: AGENT_MODEL)")
    p.add_argument("--mock", action="store_true", help="use the mock model (no Ollama) to see the output format")
    a = p.parse_args()
    print("Hardware:\n  " + "\n  ".join(hardware()))
    if a.mock:
        ok = asyncio.run(run_model(MockLLM(delay=0.01), "mock"))
    else:
        ok = True
        for m in a.model or [AGENT_MODEL]:
            ok = asyncio.run(run_model(OllamaClient(model=m), m)) and ok
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
