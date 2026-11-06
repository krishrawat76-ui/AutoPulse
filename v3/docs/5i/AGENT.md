# Ask AutoPulse: the local agent (spec 5I)

Ask AutoPulse is a chat drawer on the dashboard (the speech-bubble icon in the top bar, or Ctrl/⌘ K). Questions go to a
**local** language model through [Ollama](https://ollama.com). It runs on the laptop: there is no API key and nothing
leaves the machine. The model is not trained by us. It is a ready-made open model that answers from the live data
through tools (`backend/agent/tools.py`) and the dashboard's glossary.

If Ollama isn't running, everything still works: the chat answers from the built-in offline answers (`intents.js`) and
says so ("Offline answers").

> **Status:** this build was written on a machine with no Ollama. Everything around the model is built and tested
> with a mock model. The real Ollama call is marked `TODO(local)`. Check it on the laptop with one command:
>
> ```bash
> python -m backend.agent.check
> ```
>
> Run it from `v3/` with the project's Python (the `.venv` that `run.bat` / `run.command` creates).

---

## 1. Install Ollama

### Windows 10/11

1. Download the installer from <https://ollama.com/download/windows> and run it.
   Or, in PowerShell, use `winget install Ollama.Ollama`.
2. Ollama starts by itself and sits in the system tray. It listens on `http://localhost:11434`.
3. Check it in a new terminal:

   ```bat
   ollama --version
   curl http://localhost:11434/api/tags
   ```

### macOS (Apple silicon or Intel)

1. Download the app from <https://ollama.com/download/mac>, move it to Applications and open it once.
   It runs in the menu bar.
   Or use Homebrew:

   ```bash
   brew install ollama
   ```

   ```bash
   brew services start ollama
   ```

2. Check it:

   ```bash
   ollama --version
   ```

   ```bash
   curl http://localhost:11434/api/tags
   ```

## 2. Pull the model

The default is `qwen2.5:7b-instruct`. It is a 7B instruct model with tool calling, and the download is about 4.7 GB.

```bash
ollama pull qwen2.5:7b-instruct
```

Candidates, in the order the spec asks to try them:

| Model | Download | Use when |
|---|---|---|
| `qwen2.5:7b-instruct` | ~4.7 GB | default; needs ~8 GB of free RAM (or a GPU with 6 GB+) |
| `qwen2.5:3b-instruct` | ~1.9 GB | the 7B is too slow on this laptop |
| `llama3.1:8b` | ~4.9 GB | an alternative with tool calling |
| `qwen3:4b-instruct` | ~2.5 GB | a smaller model with tool calling; the one pulled on Krish's laptop |

**Which one answers.** Without `AUTOPULSE_AGENT_MODEL`, the backend uses the first of `qwen2.5:7b-instruct`,
`qwen2.5:3b-instruct`, `qwen3:4b-instruct` and `llama3.1:8b` that is pulled (`MODEL_CHOICES` in
`backend/agent/llm.py`). `/api/agent/status` shows which one it picked. Setting `AUTOPULSE_AGENT_MODEL` pins one model;
if that model isn't pulled, the chat uses the offline answers.

Before this fallback, the backend asked only for `qwen2.5:7b-instruct`. On a laptop with only `qwen3:4b-instruct`
pulled, `/api/agent/status` said `available: false` while Ollama was running, and every question got the offline answer.

```bash
ollama pull qwen2.5:3b-instruct
```

```bash
ollama pull llama3.1:8b
```

## 3. Start AutoPulse as usual

Start AutoPulse with `run.bat` on Windows or `run.command` on macOS. When the backend starts, it loads the model in the
background and keeps it warm for 4 hours (`keep_alive`), so the first question isn't slow. Open the dashboard and press
Ctrl/⌘ K. When the model is there, the drawer's header says **Local model**.

Check it from a terminal:

```bash
curl http://localhost:8000/api/agent/status
```

## 4. Test it on the laptop (the one command)

From `v3/`, with Ollama running:

```bash
python -m backend.agent.check
```

The check asks the spec's 12 questions through the real agent loop, using fixture cars (healthy, knock, puncture,
off-topic and Hindi). It doesn't need a vehicle. For each question it prints:

- the answer
- the tools called
- the time to the first words
- the total time
- words per second and tokens per second
- the source: `model`, or `template` if the number check had to fall back

Then it runs the pass checks:

- every answer about the car used a tool
- no number appears that the data didn't give
- answers are at most 80 words
- "Acknowledge it." asks for confirmation
- the median time to the first words is under 3 s

It writes a Markdown table, with the hardware it ran on, to `logs/agent_check_<model>.md`.

To compare candidates:

```bash
python -m backend.agent.check --model qwen2.5:7b-instruct --model qwen2.5:3b-instruct --model llama3.1:8b
```

To see the output format without Ollama, use `--mock`.

**If every row says `template`**, Ollama answered but the stream wasn't understood. Look at
`OllamaClient.stream()` in `backend/agent/llm.py` (the `TODO(local)`).

### Measured speeds

These need the laptop. Fill them in from `logs/agent_check_*.md`.

| Model | Hardware | Median first words | Words/s | Tool calls right | Pass |
|---|---|---|---|---|---|
| `qwen2.5:7b-instruct` | TODO(local) | | | | |
| `qwen2.5:3b-instruct` | TODO(local) | | | | |
| `llama3.1:8b` | TODO(local) | | | | |

## 5. Switching the model

The model is one constant, `AGENT_MODEL` in `backend/agent/llm.py`. Override it with `AUTOPULSE_AGENT_MODEL` before
starting AutoPulse.

Windows (Command Prompt):

```bat
set AUTOPULSE_AGENT_MODEL=qwen2.5:3b-instruct
```

Windows (PowerShell):

```powershell
$env:AUTOPULSE_AGENT_MODEL = "qwen2.5:3b-instruct"
```

macOS:

```bash
export AUTOPULSE_AGENT_MODEL=qwen2.5:3b-instruct
```

Other settings:

| Variable | Default | What it does |
|---|---|---|
| `AUTOPULSE_AGENT_MODEL` | `qwen2.5:7b-instruct` | the Ollama model tag |
| `AUTOPULSE_OLLAMA_URL` | `http://localhost:11434` | where Ollama listens |
| `AUTOPULSE_AGENT_KEEP_ALIVE` | `4h` | how long Ollama keeps the model loaded |
| `AUTOPULSE_AGENT_MOCK` | unset | `1` = no model: the answers are worded from the data (for demos without Ollama) |
| `AUTOPULSE_AGENT_LOG` | `logs/agent.jsonl` | one line per question: question, tools, latency, tokens/s, prompt version |

## 6. How the fallback works

The chat always tries the agent first. It answers the same question offline through `intents.js`, labelled **Offline
answers**, when:

- Ollama isn't running, or the model isn't pulled. `/api/agent` answers `503 {"code": "model_unavailable"}` at once.
- the request fails, or there are 30 questions a minute from one tab (`429 {"code": "rate_limited"}`).
- nothing comes back within 25 s.

If an answer had already started and the stream breaks, the chat keeps what was said and marks it "Cut short".

Inside the agent there are two more safety nets:

- **Number check:** every sentence is held back until each number in it is one that the snapshot, a tool or the person
  gave. If a sentence fails, the text shown so far is dropped and the model tries once more with a correction. If it
  fails again, the answer is a template built from the data (`backend/agent/templates.py`).
- **Time:** after 20 s per question, the answer is whatever was said so far, or the template.

To check the fallback on the laptop:

1. Quit Ollama: tray or menu bar icon › Quit, or `brew services stop ollama`.
2. Ask three questions, for example "Is my car OK?", "What is knock?" and "How are the tyres?".
3. The header says **Offline answers** and each answer is labelled.

## 7. How it works

```text
question ─► fast path (router.py): the obvious tools first ─► model (snapshot + those results, ≤ 3 tool rounds)
              │                                                  │ text, sentence by sentence, number-checked
              └─ off-topic / Hindi / Hinglish detected            ▼
                                                   SSE to the chat: meta · tool chips · actions · text · done
```

- **Every prompt** carries a compact snapshot: health score, rung, headline, open alarms, the engine verdict and the
  open view. Most questions need no tool call from the model.
- **Tools** (strict JSON schemas with enums; near-misses like "tire" or "speed map" are corrected):
  - read tools: `get_status`, `get_alarms`, `get_sensor`, `get_engine_verdict`, `get_fault_info`, `explain_term`,
    `get_history`
  - action tools: `open_view`, `highlight` (turns the Health check car to the part), `acknowledge_alarm`
- **`acknowledge_alarm` never acknowledges.** It puts a button in the chat, and only the person's click acknowledges.
- **Limits:** 3 tool rounds, 20 s, 30 questions a minute per tab, one question at a time per tab (a new one cancels
  the old). `num_predict` is 200 and the temperature is 0.2.
- **The system prompt** is in `backend/agent/system_prompt.md`. Bump its `version` when the wording changes. The log
  records which version answered.

## 8. Developing without Ollama

Run the agent dev server from `v3/`. It sends fixture frames over the live socket, serves the agent routes and uses
the mock model:

```bash
python -m backend.agent.devserver
```

Switch the fixture car:

```bash
curl -X POST localhost:8000/api/dev/kind -H "Content-Type: application/json" -d "{\"kind\": \"puncture\"}"
```

Kinds: `healthy`, `knock`, `puncture`, `low_tyre`, `off`. Add `--ollama` to use the real model with fixture cars.

Start the frontend from `v3/frontend`:

```bash
npm run dev
```

Then open <http://localhost:5173/dashboard>.

Tests:

```bash
python -m pytest tests/test_agent_tools.py tests/test_agent_loop.py
```

```bash
npm test
```

```bash
node scripts/agent-e2e.mjs
```

- The `pytest` command runs the tools, router, number check, loop limits, the confirm rule, and the 503/429/cancel
  routes.
- `npm test` runs the SSE client, the fallbacks and the data sync. Run it in `v3/frontend`.
- `node scripts/agent-e2e.mjs` runs the scripted Q&A in a browser. It needs the dev server and `npm run dev`.

The backend reads the dashboard's glossary and view list from `backend/agent/data/*.json`. After you change
`copy/glossary.js` or `assistant/views.js`, run `npm run export-agent-data`. A test fails until you do.

## 9. Still to do on the laptop (`TODO(local)`)

- `backend/agent/llm.py`, `OllamaClient.stream()`: the real `/api/chat` call (streaming and tool calls). Run
  `python -m backend.agent.check`.
- `backend/agent/llm.py`, `OllamaClient.warm()`: confirm that the first question after a cold start is quick.
- Spec 5I §6 step 3, prompt tuning:
  1. Run the check for each candidate.
  2. Adjust `system_prompt.md` until every pass check is green.
  3. Fill in the speeds table above and pick the default.
