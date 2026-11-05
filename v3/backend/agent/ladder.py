"""The dashboard's one severity ladder, in Python, so the agent says exactly what the screen says.

A port of frontend/src/copy/ladder.js (keep the two in step; tests/test_agent_ladder.py checks the cases the frontend's
tests check). It re-reads the backend's alerts and engine state in a driver's words:
    rung      none · advisory · warning · moderate · critical
    headline  from the rung only
    score     the backend score, clamped into the rung's band
"""
import re

RUNGS = ["none", "advisory", "warning", "moderate", "critical"]
RANK = {r: i for i, r in enumerate(RUNGS)}

HEADLINE = {
    "none": "All systems normal",
    "advisory": "Unusual noise",
    "warning": "Service required",
    "moderate": "Drive moderately",
    "critical": "Stop safely",
}
BANDS = {"none": (96, 100), "advisory": (86, 95), "warning": (70, 85), "moderate": (41, 69), "critical": (0, 40)}
STATUS = {"none": "ok", "advisory": "info", "warning": "warning", "moderate": "warning", "critical": "critical"}

FAULT_WORDS = {
    "healthy": "Sounds normal", "knock": "Engine knocking", "belt_squeal": "Belt squealing", "misfire": "Misfiring",
    "valve_tick": "Valve ticking", "bearing": "Bearing whine", "imbalance": "Engine shaking",
}
ENGINE_FAULT_RUNG = {"knock": "moderate", "misfire": "moderate", "valve_tick": "warning", "bearing": "warning",
                     "belt_squeal": "warning", "imbalance": "warning"}

# engine alerts, by the title backend/live.py gives them (ENGINE_ADVICE)
ENGINE_ALERTS = {
    "Engine knock (detonation)": {"fault": "knock", "title": "Engine knocking", "sub": "Ease off. Shift up.",
                                  "detail": "Engine knocking under load. Avoid hard acceleration and have it checked."},
    "Engine misfire": {"fault": "misfire", "title": "Misfiring", "sub": "Ease off. Get it checked.",
                       "detail": "Engine misfiring. Avoid hard acceleration and have it checked."},
    "Valve train wear (tappet tick)": {"fault": "valve_tick", "title": "Valve ticking", "sub": "Check the oil. Book a valve check.",
                                       "detail": "Valve ticking. Safe to drive; book a valve clearance check."},
    "Accessory bearing fault": {"fault": "bearing", "title": "Bearing whine", "sub": "Have the pulley bearings checked.",
                                "detail": "Bearing whine. Have the alternator and idler bearings checked."},
    "Belt slipping": {"fault": "belt_squeal", "title": "Belt squealing", "sub": "Check belt tension.",
                      "detail": "Belt squealing. Check tension at the next stop."},
    "Imbalance or worn engine mount": {"fault": "imbalance", "title": "Engine shaking", "sub": "Have the mounts checked.",
                                       "detail": "Engine shaking. Have the mounts and pulleys checked."},
}

# hard-limit rule alerts (autopulse/rules.py), matched on the start of the title; the fault id is the agent's own
RULE_ALERTS = [
    (r"^Rapid pressure loss - (.+) tyre", lambda m: {"fault": "puncture", "rung": "critical", "title": f"Puncture · {m[1]} tyre",
                                                    "sub": "Slow down. Stop safely.", "where": f"{m[1]} tyre",
                                                    "detail": f"The {m[1]} tyre is losing pressure fast. Slow down and stop safely."}),
    (r"^Low pressure - (.+) tyre", lambda m: {"fault": "low_tyre", "rung": "warning", "title": f"Low tyre · {m[1]}",
                                             "sub": "Inflate at the next stop.", "where": f"{m[1]} tyre",
                                             "detail": f"The {m[1]} tyre is low. Inflate it at the next stop."}),
    (r"^Oil pressure lost", lambda m: {"fault": "oil_pressure", "rung": "critical", "title": "Oil pressure lost",
                                       "sub": "Stop. Switch off now.", "where": "engine",
                                       "detail": "Oil pressure lost. Stop and switch off now."}),
    (r"^Serpentine belt likely broken", lambda m: {"fault": "belt_broken", "rung": "critical", "title": "Belt broken",
                                                   "sub": "Stop safely.", "where": "engine",
                                                   "detail": "The drive belt has likely broken: no charging, no cooling. Stop safely."}),
    (r"^Engine overheating", lambda m: {"fault": "overheating", "rung": "critical", "title": "Engine overheating",
                                        "sub": "Stop safely. Let it cool.", "where": "cooling",
                                        "detail": "Engine overheating. Stop safely and let it cool."}),
    (r"^Engine running hot", lambda m: {"fault": "running_hot", "rung": "warning", "title": "Running hot",
                                        "sub": "Check the coolant level.", "where": "cooling",
                                        "detail": "Running hot. Check the coolant level soon."}),
    (r"^Battery not charging", lambda m: {"fault": "battery", "rung": "warning", "title": "Battery not charging",
                                          "sub": "Have the alternator checked.", "where": "battery",
                                          "detail": "Battery not charging. Have the alternator checked."}),
    (r"^Possible fuel leak", lambda m: {"fault": "fuel_leak", "rung": "critical", "title": "Fuel leak",
                                        "sub": "Stop safely. No flames.", "where": "fuel",
                                        "detail": "Possible fuel leak. Stop safely and keep flames away."}),
    # information, not a fault: they never move the ladder
    (r"^Engine running lean at idle", lambda m: {"fault": "lean_idle", "rung": "none", "title": "Lean at idle",
                                                 "sub": "Check for a vacuum leak.", "where": "fuel"}),
    (r"^Engine not reaching temperature", lambda m: {"fault": "slow_warmup", "rung": "none", "title": "Slow to warm up",
                                                     "sub": "Thermostat may be stuck open.", "where": "cooling"}),
    (r"^Low fuel", lambda m: {"fault": "low_fuel", "rung": "none", "title": "Low fuel", "sub": "Refuel soon.", "where": "fuel"}),
]
BY_SEVERITY = {"critical": "critical", "warning": "warning", "info": "none"}


def plain_alert(a):
    """One backend alert in the ladder's words: {**alert, rung, status, title, sub, detail, fault, where, raw}."""
    if not a:
        return None
    eng = ENGINE_ALERTS.get(a["title"])
    w = None
    if eng:
        w = {**eng, "rung": ENGINE_FAULT_RUNG[eng["fault"]], "where": "engine"}
    else:
        for pattern, make in RULE_ALERTS:
            m = re.match(pattern, a["title"])
            if m:
                w = make(m)
                break
    if w is None:
        w = {"rung": BY_SEVERITY.get(a.get("severity"), "warning"), "title": a["title"],
             "sub": (a.get("actions") or [""])[0], "fault": None, "where": None}
    return {**a, **w, "status": STATUS[w["rung"]], "detail": w.get("detail") or a.get("message", ""), "raw": a["title"]}


def plain_alerts(alerts):
    """Every alert in plain words, worst rung first (stable within a rung)."""
    out = [plain_alert(a) for a in (alerts or [])]
    return sorted(out, key=lambda x: -RANK[x["rung"]])


def engine_rung(engine):
    if not engine or engine.get("state") == "off":
        return "none"
    if engine.get("fault") in ENGINE_FAULT_RUNG:
        return ENGINE_FAULT_RUNG[engine["fault"]]
    if engine.get("status") in ("info", "unsure"):
        return "advisory"
    return "none"


def ladder(latest):
    """{rung, status, headline, score, top, alerts} for one frame (None without a frame)."""
    if not latest:
        return None
    alerts = plain_alerts(latest.get("alerts"))
    top = next((a for a in alerts if a["rung"] != "none"), None)
    rung = top["rung"] if top else "none"
    er = engine_rung(latest.get("engine"))
    if RANK[er] > RANK[rung]:
        rung = er
    lo, hi = BANDS[rung]
    score = round(min(hi, max(lo, latest.get("score", 100) if latest.get("score") is not None else 100)))
    return {"rung": rung, "status": STATUS[rung], "headline": HEADLINE[rung], "score": score, "top": top, "alerts": alerts}
