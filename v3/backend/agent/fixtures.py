"""Fixture frames for the agent's tests, the dev server and the local model check: the same shape LiveHub.process
returns (backend/live.py), for a healthy sedan, the same car with knock confirmed, with a front-left puncture, with
a low tyre (a warning), and with the engine off. `history(kind)` is the 1 Hz rows the charts read, 15 minutes long.
"""
import math

CLASSES = ["Healthy", "Misfire", "Knock / detonation", "Belt squeal", "Valve tick", "Bearing whine", "Imbalance"]
KINDS = ("healthy", "knock", "puncture", "low_tyre", "off")


def _row(seq, kind):
    rpm = 0 if kind == "off" else 2458 + round(120 * math.sin(seq / 3))
    anomaly = None if kind == "off" else round((5.2 if kind == "knock" else 2.4) + 0.3 * math.sin(seq / 5) ** 2, 2)
    fl = 33.0
    if kind == "puncture":                       # 33 psi until two minutes ago, then down to 18 psi now
        fl = 33.0 if seq < -120 else max(8.0, round(33.0 - (seq + 120) * 0.125, 1))
    if kind == "low_tyre":
        fl = 24.0
    return {
        "speed_kph": 0 if kind == "off" else 62, "rpm": rpm, "coolant_c": 90, "oil_pressure_bar": 0 if kind == "off" else 3.4,
        "battery_v": 12.6 if kind == "off" else 14.1, "fuel_level_pct": 71, "tyre_fl_psi": fl, "tyre_fr_psi": 33.0,
        "tyre_rl_psi": 32.0, "tyre_rr_psi": 32.0, "ltft_pct": 1, "engine_load": 0 if kind == "off" else 41,
        "throttle_pct": 0 if kind == "off" else 22, "clock": 1000 + seq, "t": 300 + seq, "ignition": kind != "off",
        "score": {"healthy": 96, "knock": 61, "puncture": 40, "low_tyre": 84, "off": 100}[kind], "anomaly": anomaly,
        "healthy_p": None if kind == "off" else (0.03 if kind == "knock" else 0.97),
    }


def _ok(id_, name, zones, detail, status="ok"):
    return {"id": id_, "name": name, "zones": zones, "status": status, "detail": detail}


def frame(kind="healthy", seq=0):
    if kind not in KINDS:
        raise ValueError(f"kind must be one of {KINDS}")
    row = _row(seq, kind)
    off = kind == "off"
    knock = kind == "knock"
    engine = {"state": "off", "status": "ok", "label": "Engine off", "source": "simulated"} if off else {
        "state": "running", "status": "critical" if knock else "ok", "label": "Knock / detonation" if knock else "Healthy",
        "fault": "knock" if knock else "healthy", "confidence": 0.93 if knock else 0.97, "healthy_p": row["healthy_p"],
        "anomaly": row["anomaly"], "threshold": 3.5, "learned": 34, "context": "warm_mid", "classes": CLASSES,
        "source": "simulated", "unsure_below": 0.45,
        "ensemble": [0.03, 0.01, 0.93, 0.01, 0.01, 0.005, 0.005] if knock else [0.97, 0.005, 0.005, 0.005, 0.005, 0.005, 0.005],
        "votes": {"Fused SVM": [0.02, 0.01, 0.95, 0.01, 0.005, 0.0025, 0.0025], "Fused ANN": [0.04, 0.01, 0.91, 0.02, 0.01, 0.005, 0.005]} if knock
        else {"Fused SVM": [0.98, 0.004, 0.004, 0.004, 0.004, 0.002, 0.002], "Fused ANN": [0.96, 0.008, 0.008, 0.008, 0.008, 0.004, 0.004]},
    }
    alerts = []
    tyres = _ok("tyres", "Tyres", [], "All four 33/33/32/32 psi")
    if knock:
        alerts.append({"severity": "critical", "title": "Engine knock (detonation)",
                       "message": "Sharp 5.5-8 kHz ringing just after firings: fuel is detonating instead of burning. Model confidence 93%.",
                       "actions": ["Ease off the throttle and change up a gear", "Fill the recommended octane next time",
                                   "Persistent knock damages pistons: get it checked"], "maps_url": ""})
    if kind == "puncture":
        alerts.append({"severity": "critical", "title": "Rapid pressure loss - front-left tyre",
                       "message": f"Front-left tyre at {row['tyre_fl_psi']:.0f} psi and dropping fast.",
                       "actions": ["Slow down gradually, don't brake hard", "Hazard lights on", "Change to the spare or call roadside help"],
                       "maps_url": ""})
        tyres = _ok("tyres", "Tyres", ["tyre_fl"], f"Front-left {row['tyre_fl_psi']:.0f} psi", "critical")
    if kind == "low_tyre":
        alerts.append({"severity": "warning", "title": "Low pressure - front-left tyre", "message": "Front-left tyre at 24 psi.",
                       "actions": ["Top up at the next air pump", "Check for a nail if it keeps dropping"], "maps_url": ""})
        tyres = _ok("tyres", "Tyres", ["tyre_fl"], "Front-left 24 psi", "warning")
    systems = [
        _ok("ecu", "ECU & fault codes", ["engine"], "No stored or pending codes"),
        _ok("battery", "Battery & charging", ["battery"], f"{'Resting' if off else 'Charging'} · {row['battery_v']:.1f} V"),
        _ok("engine", "Engine sound & vibration", ["engine"], "Engine off" if off else
            ("Knock / detonation · 93%" if knock else "Normal · 97% healthy"), "critical" if knock else "ok"),
        _ok("cooling", "Cooling system", ["cooling"], "Coolant 90 °C"),
        _ok("oil", "Lubrication", ["engine"], "Engine off" if off else "Oil 3.4 bar at 2458 rpm"),
        _ok("fuel", "Fuel & intake", ["fuel"], "Fuel 71% · trims +1%"),
        tyres,
        _ok("brakes", "Brakes", [], "Pads ~68% · fluid OK"),
    ]
    return {"type": "frame", "seq": seq, "vehicle": {"car_type": "sedan", "unit": 8, "name": "Vehicle laptop", "label": "Sedan"},
            "row": row, "engine": engine, "systems": systems, "zones": {}, "score": row["score"],
            "verdict": "Good to go" if kind in ("healthy", "off") else "Stop safely" if kind == "puncture" else "Drive, but book a service",
            "alerts": alerts, "sig": None,
            "link": {"state": "live", "host": "127.0.0.1", "port": 8200, "frames": 900 + seq, "latency_ms": 4}}


def history(kind="healthy", seconds=900):
    """The last `seconds` 1 Hz rows, oldest first, ending at seq 0 (the frame's own row)."""
    return [_row(s, kind) for s in range(-seconds + 1, 1)]
