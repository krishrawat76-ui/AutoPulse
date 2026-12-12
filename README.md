<div align="center">

# AutoPulse

### Your car's heartbeat, read by the sensors it already has.

AutoPulse listens to an engine through its **vibration, sound and OBD-II data**, turns each second into a frequency signature, and recognises **misfire, knock, valve wear and 12 other faults** before they become breakdowns.

[![HackHive 2026](https://img.shields.io/badge/HackHive_2026-Penultimate_round-ff5a1f?style=flat-square)](#hackathon)
[![Honeywell problem statement](https://img.shields.io/badge/Problem_statement-Honeywell-d71920?style=flat-square)](#hackathon)
![React](https://img.shields.io/badge/React_19-20232a?style=flat-square&logo=react&logoColor=61dafb)
![three.js](https://img.shields.io/badge/three.js-000000?style=flat-square&logo=threedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![scikit-learn](https://img.shields.io/badge/scikit--learn-f7931e?style=flat-square&logo=scikitlearn&logoColor=white)
![PyTorch](https://img.shields.io/badge/PyTorch-ee4c2c?style=flat-square&logo=pytorch&logoColor=white)

<a href="docs/media/landing-tour.mp4"><img src="docs/media/landing-tour.webp" alt="Scrolling through the AutoPulse landing page: particle hero, sensor array around a crankshaft, signal pipeline and fault clusters" width="900"></a>

<sub>The landing page, rendered in real time with WebGL. <a href="docs/media/landing-tour.mp4">Watch the full-quality video</a>.</sub>

</div>

---

## At a glance

| Result | What it measures |
|---|---|
| **90.3%** | fault accuracy on **321 real engine recordings**, tested on recordings the model never saw |
| **3 s** | from a fault appearing on the car to the dashboard naming it |
| **0** | false engine alarms in 30 minutes of healthy driving across 3 car types |
| **11 / 11** | misfires caught on MathWorks' Simulink engine model, run blind |
| **14% vs 31%** | false alarms on real healthy trips: adaptive per-car baseline vs a fixed threshold |

---

## The dashboard

One laptop plays the car and streams its sensors. The other is the dashboard: it never sees what was broken and has to work it out from the data alone.

<table>
<tr>
<td width="50%"><img src="docs/media/cockpit-healthy.jpg" alt="Cockpit view with a healthy engine: health score 100, see-through car, live waveform"></td>
<td width="50%"><img src="docs/media/cockpit-misfire.jpg" alt="Cockpit view after a misfire is injected: alarm banner, score drops to 53, engine zone glows"></td>
</tr>
<tr>
<td align="center"><b>Cockpit, healthy.</b> Grey while all is well: colour only means an alarm.</td>
<td align="center"><b>Misfire injected.</b> Named within 3 s, the engine bay lights up, the score drops.</td>
</tr>
<tr>
<td><img src="docs/media/signature-lab.jpg" alt="Signature lab: verdict, detectors, spectrum with the knock band and model votes"></td>
<td><img src="docs/media/health-check.jpg" alt="Health check: x-ray car and eight subsystem checks with the misfire flagged"></td>
</tr>
<tr>
<td align="center"><b>Signature lab.</b> The verdict, two detectors, the spectrum and every model's vote.</td>
<td align="center"><b>Health check.</b> Eight subsystems, each explained, with the fault zone on the X-ray car.</td>
</tr>
<tr>
<td><img src="docs/media/insights.jpg" alt="Insights: adaptive baseline against a fixed threshold over 240 simulated days"></td>
<td><img src="docs/media/evidence.jpg" alt="Evidence: accuracy, macro F1 and confusion matrix on real engine recordings"></td>
</tr>
<tr>
<td align="center"><b>Insights.</b> Why the per-car baseline beats a fixed limit across seasons and wear.</td>
<td align="center"><b>Evidence.</b> Real-data results with confidence intervals and the confusion matrix.</td>
</tr>
<tr>
<td><img src="docs/media/cockpit-light.jpg" alt="The cockpit in the light theme"></td>
<td><img src="docs/media/vehicle-panel.jpg" alt="Vehicle control panel: car picker, live sensor readout and breakdown buttons"></td>
</tr>
<tr>
<td align="center"><b>Light theme.</b> Tuned for projectors, text contrast 4.5:1 and up.</td>
<td align="center"><b>The vehicle laptop.</b> Drive the car and break things on purpose.</td>
</tr>
</table>

<details>
<summary><b>More: live drive and the landing page sections</b></summary>
<br>

| | |
|---|---|
| <img src="docs/media/live-drive.jpg" alt="Live drive: speed, rpm and rolling coolant trend against its limit"> | <img src="docs/media/landing-pipeline.jpg" alt="Landing page: Raw signal in, fingerprint out"> |
| **Live drive.** Rolling telemetry against the hard safety limits. | **Signal pipeline.** Eight sensor channels become one 28-number fingerprint. |
| <img src="docs/media/landing-recognition.jpg" alt="Landing page: four engine states as particle clusters"> | |
| **Recognition.** The four engine states as clusters the models tell apart. | |

</details>

---

## How it works

```mermaid
flowchart LR
  subgraph V["Vehicle laptop"]
    C["Simulated car<br/>5 types · 3 drive modes<br/>15 injectable faults"]
  end
  subgraph D["Dashboard laptop"]
    S["Signatures<br/>28 features per second"]
    M["4 models vote<br/>SVM · Softmax · ANN · CNN"]
    B["Adaptive baseline<br/>learns this car's normal"]
    R["Safety rules<br/>hard OBD-II limits"]
    UI["React + three.js<br/>dashboard"]
  end
  C -- "WebSocket, 1 frame/s<br/>OBD-II + 24 kHz vibration + crank speed" --> S
  S --> M --> UI
  S --> B --> UI
  C -. "OBD-II values" .-> R --> UI
```

1. **Sense.** Every second the car sends 19 OBD-II values, one second of 24 kHz engine vibration and the crank speed at every firing (about 65 kB/s). It never sends what is wrong.
2. **Fingerprint.** The dashboard turns the vibration into a spectrum, spectrogram, envelope and engine orders, then boils it down to 28 features.
3. **Decide.** Four models vote over a 5-second window. A per-car baseline flags anything unusual for *this* car, and hard limits on the OBD-II data catch leaks, punctures and overheating.
4. **Explain.** The dashboard says what is wrong, where, and what the driver should do, in one sentence.

Deeper reading: [architecture](v3/docs/ARCHITECTURE.md) · [project walkthrough](v3/docs/WALKTHROUGH.md) · [OBD-II primer](v3/docs/OBD2_EXPLAINED.md) · [concept report (PDF)](v3/report/AutoPulse-Concept-Report.pdf)

---

## Features

- **A car you can break.** Five car types, three drive modes, 6 engine faults heard through vibration and 9 vehicle faults over OBD-II, switched on and off while it drives.
- **Real two-laptop network.** UDP discovery on the LAN, a 4-digit pairing code, auto-reconnect and live latency.
- **Control-room cockpit.** Follows the ISA-101 alarm philosophy: grey when healthy, colour and a priority shape only for alarms, and an acknowledgeable alarm banner.
- **Signature lab.** A 720° engine-cycle dial, the spectrum with the knock band shaded, per-model votes and a scrubbable timeline. It also runs real engine audio, from a clip or the live microphone, through models trained only on real recordings.
- **Ask AutoPulse.** Press Ctrl/⌘ K and ask "Why is the score low?". It answers in one sentence from the live data and jumps to the screen that shows why. No language model, so nothing is made up, and it works offline.
- **Printable health report.** One sheet with the score, the vote, every channel against its normal band, and what to do next.
- **WebGL landing page.** A GPU fluid simulation and about 46,000 GPU particles, a procedural crankshaft with eight sensors around it, and a scroll story from raw signal to diagnosis. It adapts its quality to the device.
- **Accessibility.** Light theme at 4.5:1 contrast and up. The landing page respects `prefers-reduced-motion` (fades instead of flights, frozen fluid) and mirrors its 3-D sensor cards in a list screen readers can read.

---

## Tech stack

| Layer | Tools |
|-------|-------|
| **Front end** | React 19, TypeScript, Vite, three.js, React Three Fiber, GSAP, Lenis, d3-scale, custom GLSL shaders |
| **Back end** | Python, FastAPI, WebSockets, Uvicorn |
| **Signal processing and ML** | NumPy, SciPy, scikit-learn (SVM, Softmax regression, MLP), PyTorch (spectrogram CNN), joblib |
| **Verification** | MATLAB and Simulink cross-checks, pytest, Playwright, Node test runner |
| **3-D assets** | Blender scripts that turn CC BY car models into technical line art |

---

## Run it

You need Python 3.10+ and Node 18+. One laptop is enough for a demo.

```bash
git clone https://github.com/krishrawat76-ui/AutoPulse.git
cd AutoPulse/v3
./run.command 3        # macOS / Linux
run.bat                # Windows, then choose 3 (Both)
```

The launcher installs what it needs, starts everything already paired, and opens:

- **http://localhost:5173/**: the landing page
- **http://localhost:5173/dashboard**: the dashboard
- **http://localhost:5173/vehicle.html**: the car. Start the engine, then inject a fault.

For two laptops, pairing, ports and troubleshooting, see [v3/docs/SETUP.md](v3/docs/SETUP.md).

---

## Results

Real-data rows are the ones that count.

| Test | Data | Result |
|------|------|--------|
| Fault classification from engine sound | 321 **real** recordings, held out by recording | **90.3%** (SVM), 91.0% per recording |
| Bearing faults | **Real** CWRU vibration, unseen motor load | 100% (a known easy benchmark) |
| Adaptive baseline on real driving | 129 **real** carOBD trips | False alarms on **14%** of healthy trips vs 31% fixed; 91% of vacuum leaks caught |
| Misfire on an independent simulator | MATLAB crankshaft dynamics, 84 runs | **100%** detected, cylinder named 100% |
| Misfire on **MathWorks' Simulink engine** | Powertrain Blockset example, run blind | **11 / 11** detected, 2 false alarms in 71 strokes |
| DSP cross-check | All 28 features recomputed in MATLAB | Agree to 6 × 10⁻¹⁴ |
| Live pipeline | 30 min of healthy driving + every fault | 0 false engine alarms; engine faults named in 3 s |

---

## Repository layout

The project grew in three stages. Each folder runs on its own.

| Folder | What it is |
|--------|------------|
| **[`v3/`](v3/)** | **Latest.** Two laptops plus the whole team's work: landing page, light theme, Signature lab, engine audio, sensor fusion, robustness tests, health report. [README](v3/README.md) |
| [`v2/`](v2/) | The two-laptop version: vehicle node, live pipeline, line-art cars. [README](v2/README.md) |
| [`v1/`](v1/) | Round 1: the research pipeline, single-laptop dashboard and concept report. [README](v1/README.md) |
| `docs/media/` | The screenshots and video on this page |

Inside `v3/`: `frontend/` (React and three.js), `backend/` (dashboard API and live pipeline), `vehicle/` (the car node), `autopulse/` (signal processing, models, baseline, rules), `matlab/` (cross-checks), `models/` (trained models and every results file), `tests/`.

---

## Hackathon

Built by team **Git Happens** for **HackHive 2026** on the Honeywell problem statement *Automobile engine data: signature extraction and pattern recognition*. The team reached the **penultimate round**.

## Team

| Who | Built |
|-----|-------|
| **Krish Rawat** ([@krishrawat76-ui](https://github.com/krishrawat76-ui)) | The front end: the React dashboard and its six live views, WebSocket live charts, GSAP and three.js transitions, the light theme, the Signature lab and the WebGL landing page |
| **Arnav Sinha** | Contributed to the codebase |
| **Parth Pungle** | Real-audio models, sensor fusion, robustness tests, the Evidence page and the health report |
| **Sparsh** | Live microphone analysis |

---

## Credits and data

- Car models: CC BY 4.0 from Sketchfab, converted to line art. Full list in [v3/README.md](v3/README.md#car-models).
- Landing-page techniques (stable fluids, GPGPU particles, simplex and curl noise) and library licences are credited in [v3/README.md](v3/README.md#landing-page).
- Datasets: carOBD, the CWRU Bearing Data Center, and Hugging Face engine-audio and engine-condition datasets. They are downloaded by `scripts/download_data.py` and not committed.
