# AutoPulse

**Your car's heartbeat, read by the sensors it already has.**

Built for the Honeywell problem statement *Automobile engine data: signature extraction and pattern recognition*.

![The AutoPulse cockpit: a healthy car on the stage, sensor trends on the left, the engine models' verdict on the right](docs/screenshots/cockpit-dark.jpg)

## For the judges: AutoPulse in one minute

**What it does, in plain words.** An engine sounds and shakes in a particular way when it is healthy. When something starts to go
wrong (knock, a misfire, a worn valve, a slipping belt), that sound changes long before the car breaks down. AutoPulse listens to the
engine's vibration and reads the car's standard OBD-II data (speed, rpm, coolant, oil pressure, battery, tyre pressures). It learns what
*this particular car* normally sounds like, notices when it drifts away from that, names the likely fault, and tells the driver in
plain words what to do: "Engine knocking. Ease off. Shift up.", "Puncture · front-left tyre. Slow down. Stop safely."

**How we show it.** Two laptops. One laptop *is* the car: a simulated engine streams its sensors once a second, and you break
things on purpose from its control panel. The other laptop is the dashboard. It is never told what you broke: it works it out from
the sensor data alone, live, in a few seconds.

| | |
|---|---|
| ![The vehicle laptop's control panel: the car, its live sensors, and buttons to inject breakdowns](docs/screenshots/vehicle-panel.jpg) | ![The dashboard during a knock alarm, in the light theme: the banner says Engine knocking, Ease off, Shift up](docs/screenshots/alarm-light.jpg) |
| **The car.** Pick a car, start the engine, choose a drive mode, inject a breakdown. | **The dashboard.** Knock injected on the other laptop: named, located on the car, with what to do. |

![The Signature lab: the engine's spectrum against this car's learned normal, the detectors and the model votes](docs/screenshots/lab-dark.jpg)

*The Signature lab during that knock shows why: the classifier raises the alarm (0.99 against its 0.50 line), the deviation from this
car's normal is shown beside it as advisory only, the spectrum lights up in the 5.5–8 kHz knock band, and each model's vote is listed.*

### Architecture

```mermaid
flowchart LR
  subgraph V["Vehicle laptop"]
    CP["Control panel<br/>/vehicle.html<br/>car · ignition · breakdowns"]
    VN["Vehicle node<br/>FastAPI :8200<br/>simulated car, 1 frame/s:<br/>OBD-II row + 1 s of 24 kHz vibration"]
    CP -- "POST /api/control, /inject, /repair" --> VN
  end
  subgraph D["Dashboard laptop"]
    API["Dashboard API<br/>FastAPI :8000<br/>28 signature features → SVM · Softmax · ANN · CNN vote<br/>per-car adaptive baseline · OBD safety rules"]
    UI["React dashboard<br/>/dashboard<br/>Cockpit · Health check · Live drive<br/>Signature lab · Insights · Evidence"]
    ST["3-D stage<br/>three.js car, zones lit by health"]
    API -- "WebSocket /api/ws/live<br/>one diagnosed frame per second" --> UI
    UI --- ST
  end
  VN -- "WebSocket /ws/stream?code=1234<br/>(pairing code)" --> API
  VN -. "UDP beacon :8201 ‘I’m here’" .-> API
```

Text version: **vehicle node** (simulated car and its sensors) → WebSocket stream → **FastAPI dashboard API** (signatures, models,
baseline, rules, about 20 ms per frame) → WebSocket → **React dashboard and the 3-D car stage**. The wire format and the per-frame
pipeline are in [v3/docs/ARCHITECTURE.md](v3/docs/ARCHITECTURE.md).

### How to run it

You need **Python 3.10+** and **Node.js** (LTS). The launcher installs everything else the first time.

| | Windows | macOS / Linux |
|---|---|---|
| **One laptop (easiest for judging)** | double-click [`v3/run.bat`](v3/run.bat), choose **3 Both** | `./v3/run.command 3` (first time: `chmod +x v3/run.command`) |
| **Two laptops: the car** | `v3/run.bat` → **1 Vehicle** | `./v3/run.command 1` |
| **Two laptops: the screen** | `v3/run.bat` → **2 Dashboard**, then **Vehicle link** → pick the car → its 4-digit code | `./v3/run.command 2` |

Then open **http://localhost:5173/dashboard** (the dashboard) and **http://localhost:5173/vehicle.html** (the car's control panel).
In the control panel, start the engine and press **Knock / detonation**: within a few seconds the dashboard raises the alarm. **Repair all**
puts the car right. Both laptops must be on the same network; allow Python through the firewall on private networks. Requirements,
roles, pairing and troubleshooting: [v3/docs/SETUP.md](v3/docs/SETUP.md).

**Repeatable demo (developers).** With option 3 running, open **http://localhost:5173/dashboard?demo=1**: a *Run demo* bar plays a
scripted 90-second story through the vehicle's own control endpoints (healthy → knock injected → alarm → acknowledged → puncture →
repair all), with a step indicator, Pause and Reset. It exists only in the development server and only with that flag.

### How it detects a fault

Three independent layers, so no single model decides on its own:

1. **Classifier: what does this sound like?** Every second, 1 s of vibration becomes **28 signature features** (engine orders, band
   energies, kurtosis, crest factor, envelope and spectral shape) and a spectrogram. Four models vote: **SVM, Softmax regression, an ANN
   and a CNN**. The verdict is the average of the last 5 seconds, and a fault is named only when it holds at least 50% for two frames in
   a row; when the models disagree the dashboard says so ("the models disagree about this sound") instead of guessing.
2. **Deviation: is this normal for *this* car? (advisory only)** An adaptive baseline learns each car's own fingerprint, separately for cold and warm
   and for each rpm band (normal at 800 rpm cold is not normal at 2,500 rpm warm). It shows as "1.7 / 3.5": how far this second is from
   the car's normal, against the alarm line. It learns only from healthy-looking seconds and freezes the moment something looks wrong, so
   a developing fault is never learned as the new normal. Deviation alone never raises an alarm: a sound that is off-normal but that the
   classifier cannot name is shown as *Unusual noise*, an advisory note to keep an eye on.
3. **Safety rules: hard limits that never adapt.** Overheating, low oil pressure, a puncture or a dead alternator are checked on the raw
   OBD-II values, separately from any model, so they never drift and never wait for one.

**It advises, it never acts.** AutoPulse never controls the car. It tells the driver how serious something is (critical, warning or
advisory, each with its ISA-18.2 alarm shape, never colour alone) and what to do, and leaves the decision to them and their mechanic.
Acknowledging an alarm stops it flashing; it stays on screen until the fault clears.

#
