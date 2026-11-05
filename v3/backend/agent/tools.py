"""The agent's tools (spec 5I §2). Read-only data tools return small JSON with units and plain labels, from what the
backend already has (LiveHub.latest, its 15-minute history, the event log). Action tools return an `action` the route
echoes to the frontend; the frontend performs it. `acknowledge_alarm` only ever asks: the chat shows a confirm button.

Every tool has a strict JSON schema with enums (TOOL_SCHEMAS, the Ollama `tools` format). `validate(name, args)`
rejects or corrects arguments that don't match before a tool runs, so a small model's near-misses ("tire", "the speed
map", 3600 seconds) still land, and anything unrecoverable comes back as an error the model can read.
"""
import json
import re
from dataclasses import dataclass, field
from pathlib import Path

from .faults import FAULTS, FAULT_IDS
from .ladder import FAULT_WORDS, HEADLINE, ladder, plain_alert

DATA = Path(__file__).resolve().parent / "data"
GLOSSARY = json.loads((DATA / "glossary.json").read_text(encoding="utf-8"))
VIEWS = json.loads((DATA / "views.json").read_text(encoding="utf-8"))

# sensor -> (row key, label, unit, normal range, decimals); normal ranges are the dashboard's (components/hmi.jsx RANGES)
SENSORS = {
    "coolant": ("coolant_c", "Coolant temperature", "°C", (80, 100), 0),
    "oil_pressure": ("oil_pressure_bar", "Oil pressure", "bar", (1, 5), 1),
    "battery": ("battery_v", "Battery voltage", "V", (13.5, 14.6), 1),
    "fuel_level": ("fuel_level_pct", "Fuel level", "%", (15, 100), 0),
    "fuel_trim": ("ltft_pct", "Fuel trim", "%", (-8, 8), 0),
    "tyre_fl": ("tyre_fl_psi", "Front-left tyre", "psi", (30, 36), 0),
    "tyre_fr": ("tyre_fr_psi", "Front-right tyre", "psi", (30, 36), 0),
    "tyre_rl": ("tyre_rl_psi", "Rear-left tyre", "psi", (30, 36), 0),
    "tyre_rr": ("tyre_rr_psi", "Rear-right tyre", "psi", (30, 36), 0),
    "rpm": ("rpm", "Engine speed", "rpm", (700, 3500), 0),
    "speed": ("speed_kph", "Vehicle speed", "km/h", (0, 120), 0),
}
SENSOR_ALIASES = {
    "temperature": "coolant", "temp": "coolant", "coolant_c": "coolant", "engine_temp": "coolant", "oil": "oil_pressure",
    "voltage": "battery", "battery_v": "battery", "fuel": "fuel_level", "trim": "fuel_trim", "ltft": "fuel_trim",
    "front_left": "tyre_fl", "front_right": "tyre_fr", "rear_left": "tyre_rl", "rear_right": "tyre_rr",
    "engine_speed": "rpm", "revs": "rpm", "speed_kph": "speed", "vehicle_speed": "speed",
}
HISTORY_EVENTS = ["all", "alarm", "fault", "service"]
TABS = list(VIEWS["tabs"])
ALL_VIEWS = sorted({v for t in VIEWS["tabs"].values() for v in t["views"]})
ZONES = list(VIEWS["zones"])
CONTEXT_WORDS = {"idle": "under 1,000 rpm", "low": "1,000–1,800 rpm", "mid": "1,800–2,600 rpm", "high": "2,600 rpm and up"}

READ_TOOLS = ["get_status", "get_alarms", "get_sensor", "get_engine_verdict", "get_fault_info", "explain_term", "get_history"]
ACTION_TOOLS = ["open_view", "highlight", "acknowledge_alarm"]

# ------------------------------------------------------------------ schemas (the Ollama / OpenAI `tools` format)
def _fn(name, description, props=None, required=()):
    return {"type": "function", "function": {"name": name, "description": description, "parameters": {
        "type": "object", "properties": props or {}, "required": list(required), "additionalProperties": False}}}


TOOL_SCHEMAS = [
    _fn("get_status", "Health score, severity, headline, engine on or off, rpm, speed, engine state, and whether the data is illustrative or live."),
    _fn("get_alarms", "The open alarms: what, where, severity, the action line, acknowledged or not, since when."),
    _fn("get_sensor", "One sensor now, its normal range, and min, max and trend over the last N seconds.",
        {"name": {"type": "string", "enum": list(SENSORS)}, "seconds": {"type": "integer", "minimum": 5, "maximum": 900}}, ["name"]),
    _fn("get_engine_verdict", "What the engine models think: the top classes with their shares, the classifier against its 0.50 line, the deviation against its 3.5 line, how much normal is learned, and whether it is advisory only."),
    _fn("get_fault_info", "Plain description, likely causes, what to do and urgency for one fault.",
        {"fault_id": {"type": "string", "enum": FAULT_IDS}}, ["fault_id"]),
    _fn("explain_term", "The dashboard's own plain explanation of a word or chart (glossary).",
        {"term": {"type": "string"}}, ["term"]),
    _fn("get_history", "What happened in the last minutes: alarms raised and cleared, faults confirmed, service marks.",
        {"event": {"type": "string", "enum": HISTORY_EVENTS}, "minutes": {"type": "integer", "minimum": 1, "maximum": 15}}),
    _fn("open_view", "Open a tab, or a chart on it, for the person to look at.",
        {"tab": {"type": "string", "enum": TABS}, "view": {"type": "string", "enum": ALL_VIEWS}}, ["tab"]),
    _fn("highlight", "Point at a part of the car for 3 seconds.", {"zone": {"type": "string", "enum": ZONES}}, ["zone"]),
    _fn("acknowledge_alarm", "Offer to acknowledge an open alarm. It never acknowledges by itself: the person must confirm.",
        {"alarm_id": {"type": "string"}}, ["alarm_id"]),
]
SCHEMA_BY_NAME = {s["function"]["name"]: s["function"] for s in TOOL_SCHEMAS}

# what the chat's "working" chips say
TOOL_LABELS = {
    "get_status": "Checking the car's status", "get_alarms": "Reading the alarms", "get_engine_verdict": "Reading the engine verdict",
    "get_fault_info": "Looking up the fault", "explain_term": "Looking up the word", "get_history": "Reading recent events",
    "open_view": "Opening the view", "highlight": "Pointing at the part", "acknowledge_alarm": "Preparing to acknowledge",
}
SENSOR_CHIP = {"coolant": "coolant", "oil_pressure": "oil pressure", "battery": "the battery", "fuel_level": "fuel", "fuel_trim": "fuel trim",
               "tyre_fl": "tyres", "tyre_fr": "tyres", "tyre_rl": "tyres", "tyre_rr": "tyres", "rpm": "engine speed", "speed": "speed"}


def tool_label(name, args=None):
    if name == "get_sensor":
        return f"Checking {SENSOR_CHIP.get((args or {}).get('name'), 'the sensor')}"
    return TOOL_LABELS.get(name, name.replace("_", " ").capitalize())


# ------------------------------------------------------------------ state
@dataclass
class AgentState:
    latest: dict | None
    history: list = field(default_factory=list)
    events: object = None                       # EventLog
    context: dict = field(default_factory=dict)  # {tab, view, car_id, theme, acked: [raw titles]}
    now: float = 0.0


class ToolError(ValueError):
    """Arguments that cannot be corrected: returned to the model as {"error": ...} so it can try again."""


def _slug(s):
    return re.sub(r"[^a-z0-9]+", "_", str(s).lower()).strip("_")


def _closest(value, allowed, aliases=None):
    v = _slug(value)
    if v in allowed:
        return v
    if aliases and v in aliases:
        return aliases[v]
    v2 = v.replace("tire", "tyre").replace("the_", "")
    if v2 in allowed:
        return v2
    hits = [a for a in allowed if v2 and (a in v2 or v2 in a)]
    return hits[0] if len(hits) == 1 else None


def validate(name, args):
    """Corrected arguments for a known tool, or ToolError. Unknown keys are dropped; enums are matched leniently."""
    if name not in SCHEMA_BY_NAME:
        raise ToolError(f"unknown tool {name!r}; tools are {', '.join(SCHEMA_BY_NAME)}")
    args = dict(args or {}) if isinstance(args, dict) else {}
    props = SCHEMA_BY_NAME[name]["parameters"]["properties"]
    out = {}
    for key, spec in props.items():
        if key not in args or args[key] in (None, ""):
            continue
        val = args[key]
        if "enum" in spec:
            fixed = _closest(val, spec["enum"], SENSOR_ALIASES if key == "name" else None)
            if key == "view" and fixed is None:
                fixed = _closest(str(val).replace("map", "_map"), spec["enum"])
            if fixed is None:
                raise ToolError(f"{key}={val!r} is not one of {', '.join(spec['enum'])}")
            out[key] = fixed
        elif spec["type"] == "integer":
            try:
                n = int(float(val))
            except (TypeError, ValueError):
                raise ToolError(f"{key} must be a whole number") from None
            out[key] = max(spec.get("minimum", n), min(spec.get("maximum", n), n))
        else:
            out[key] = str(val)[:120]
    missing = [k for k in SCHEMA_BY_NAME[name]["parameters"]["required"] if k not in out]
    if missing:
        raise ToolError(f"{name} needs {', '.join(missing)}")
    if name == "open_view" and "view" in out and out["view"] not in VIEWS["tabs"][out["tab"]]["views"]:
        owner = next((t for t, d in VIEWS["tabs"].items() if out["view"] in d["views"]), None)
        if owner:
            out["tab"] = owner                      # "open the spectrum on the cockpit": the spectrum lives in the lab
        else:
            out.pop("view")
    return out


# ------------------------------------------------------------------ helpers
def _num(v, d=0):
    if v is None:
        return None
    return round(float(v), d) if d else int(round(float(v)))


def _engine_on(latest):
    return bool(latest and (latest.get("engine") or {}).get("state") not in (None, "off"))


def _data_kind(latest):
    return "illustrative" if (latest.get("engine") or {}).get("source") == "simulated" else "live"


def _context_words(ctx):
    if not ctx:
        return None
    temp, band = ctx.split("_", 1)
    return f"{'cold' if temp == 'cold' else 'warm'} engine, {CONTEXT_WORDS.get(band, band)}"


NO_CAR = {"available": False, "message": "No vehicle is streaming right now, so there is no live data."}


# ------------------------------------------------------------------ read tools
def get_status(s: AgentState):
    if not s.latest:
        return NO_CAR
    L, row = ladder(s.latest), s.latest["row"]
    on = _engine_on(s.latest)
    return {"health_score": L["score"], "severity": "healthy" if L["rung"] == "none" else L["rung"], "headline": L["headline"],
            "engine": "on" if on else "off", "rpm": _num(row.get("rpm")) if on else 0, "speed_kph": _num(row.get("speed_kph")),
            "engine_state": _context_words((s.latest.get("engine") or {}).get("context")) if on else None,
            "data": _data_kind(s.latest), "car": f"{s.latest['vehicle'].get('label', s.latest['vehicle'].get('car_type'))}, unit {s.latest['vehicle'].get('unit')}"}


def get_alarms(s: AgentState):
    if not s.latest:
        return NO_CAR
    acked = set(s.context.get("acked") or [])
    out = []
    for a in ladder(s.latest)["alerts"]:
        since = s.events.since(a["raw"]) if s.events else None
        out.append({"id": a["raw"], "what": a["title"], "where": a.get("where"), "severity": a["rung"] if a["rung"] != "none" else "note",
                    "action": a["sub"], "acknowledged": a["raw"] in acked,
                    "since_seconds": int(s.now - since) if since and s.now else None, "fault_id": a.get("fault")})
    return {"open_alarms": out, "count": len(out)} if out else {"open_alarms": [], "count": 0, "message": "No alarms are open."}


def get_sensor(s: AgentState, name, seconds=60):
    if not s.latest:
        return NO_CAR
    key, label, unit, (lo, hi), d = SENSORS[name]
    rows = [r for r in s.history[-seconds:] if r.get(key) is not None] or [s.latest["row"]]
    vals = [float(r[key]) for r in rows]
    now = float(s.latest["row"].get(key) if s.latest["row"].get(key) is not None else vals[-1])
    span = max(vals) - min(vals)
    first, last = sum(vals[: max(1, len(vals) // 5)]) / max(1, len(vals) // 5), sum(vals[-max(1, len(vals) // 5):]) / max(1, len(vals) // 5)
    tol = max(0.5 * (hi - lo) / 10, 10 ** -d)
    trend = "steady" if abs(last - first) < tol else "rising" if last > first else "falling"
    state = "normal" if lo <= now <= hi else "low" if now < lo else "high"
    if name in ("rpm", "speed", "fuel_level") and state == "high":
        state = "normal"
    return {"sensor": label, "now": _num(now, d), "unit": unit, "normal_range": [lo, hi], "state": state,
            "last_seconds": len(vals), "min": _num(min(vals), d), "max": _num(max(vals), d), "trend": trend,
            "data": _data_kind(s.latest)} | ({"note": "engine is off"} if not _engine_on(s.latest) and name in ("rpm", "oil_pressure") else {})


def get_engine_verdict(s: AgentState):
    if not s.latest:
        return NO_CAR
    e = s.latest.get("engine") or {}
    if e.get("state") == "off":
        return {"engine": "off", "message": "The engine is off, so there is no sound to judge."}
    classes = [c.split(" (")[0].split(" / ")[0] for c in e.get("classes", [])]
    shares = e.get("ensemble") or []
    top = sorted(zip(classes, shares), key=lambda x: -x[1])[:3]
    fault = e.get("fault") or "healthy"
    confirmed = fault not in ("healthy", "unsure")
    leading = max((p for c, p in zip(classes, shares) if c != "Healthy"), default=0.0)
    dev, thr = e.get("anomaly"), e.get("threshold", 3.5)
    advisory_only = (not confirmed) and dev is not None and dev > thr
    return {"verdict": FAULT_WORDS.get(fault, "Unsure, the models disagree") if fault != "unsure" else "Unsure, the models disagree",
            "fault_id": fault if confirmed else None, "top_classes": [{"class": c, "share_pct": round(100 * p)} for c, p in top],
            "classifier": {"leading_fault_share": round(leading, 2), "alarm_line": 0.5, "confirmed": confirmed},
            "deviation": {"value": round(dev, 1) if dev is not None else None, "line": thr,
                          "meaning": "how different the car sounds from its own normal; on its own only an advisory"},
            "advisory_only": advisory_only, "normal_learned_seconds": e.get("learned"),
            "data": _data_kind(s.latest)}


def get_fault_info(s: AgentState, fault_id):
    f = FAULTS[fault_id]
    return {"fault_id": fault_id, "name": f["name"], "what_it_is": f["description"], "likely_causes": f["causes"],
            "what_to_do": f["what_to_do"], "urgency": f["urgency"] if f["urgency"] != "none" else "note only",
            "headline_at_this_urgency": HEADLINE.get(f["urgency"], HEADLINE["none"])}


def explain_term(s: AgentState, term):
    q = term.lower().strip().strip("?").removeprefix("the ").strip()
    entries = GLOSSARY["entries"]
    by_id = {e["id"].lower(): e for e in entries}
    hit = by_id.get(q) or by_id.get(GLOSSARY["aliases"].get(q, "").lower())
    if not hit:
        hit = next((e for e in entries if e["label"].lower() == q), None)
    if not hit:
        hit = next((e for e in entries if q and (q in e["label"].lower() or q.replace(" ", "") in e["id"].lower())), None)
    if not hit:
        close = [e["label"] for e in entries if any(w in e["label"].lower() for w in q.split() if len(w) > 3)][:4]
        return {"found": False, "term": term, "message": "Not in the dashboard's glossary.", "close_matches": close}
    return {"found": True, "term": hit["label"], "plain": hit["hover"], **({"more": hit["detail"][:400]} if hit.get("detail") else {})}


def get_history(s: AgentState, event="all", minutes=15):
    if not s.events:
        return {"events": [], "message": "No history kept yet."}
    words = lambda e: plain_alert({"title": e["what"], "severity": e.get("severity")})["title"] if e["event"] == "alarm" else \
        FAULT_WORDS.get(e["what"], e["what"]) if e["event"] == "fault" else e["what"]   # noqa: E731
    out = [{"minutes_ago": round((s.now - e["at"]) / 60, 1), "event": e["event"], "what": words(e), "change": e.get("change")}
           for e in s.events.recent(event, minutes)]
    return {"events": out[-20:], "count": len(out), "window_minutes": minutes} if out else {"events": [], "count": 0,
                                                                                           "message": f"Nothing happened in the last {minutes} minutes."}


# ------------------------------------------------------------------ action tools: echoed to the frontend
def open_view(s: AgentState, tab, view=None):
    t = VIEWS["tabs"][tab]
    label = t["views"][view] if view else t["label"]
    return {"opened": label[0].upper() + label[1:], "action": {"type": "open_view", "tab": tab, "view": view}}


def highlight(s: AgentState, zone):
    return {"highlighted": VIEWS["zones"][zone], "seconds": 3, "action": {"type": "highlight", "zone": zone}}


def acknowledge_alarm(s: AgentState, alarm_id):
    alarms = (get_alarms(s) or {}).get("open_alarms", [])
    hit = next((a for a in alarms if a["id"] == alarm_id), None) or next(
        (a for a in alarms if alarm_id.lower() in (a["id"] + " " + a["what"]).lower()), None) or (alarms[0] if len(alarms) == 1 else None)
    if not hit:
        return {"error": "No open alarm by that name.", "open_alarms": [a["what"] for a in alarms]}
    if hit["acknowledged"]:
        return {"already_acknowledged": True, "alarm": hit["what"]}
    # never acknowledges: the frontend shows a confirm button, and only a click acknowledges it
    return {"needs_confirmation": True, "alarm": hit["what"],
            "action": {"type": "confirm_acknowledge", "alarm_id": hit["id"], "label": hit["what"]}}


IMPL = {"get_status": get_status, "get_alarms": get_alarms, "get_sensor": get_sensor, "get_engine_verdict": get_engine_verdict,
        "get_fault_info": get_fault_info, "explain_term": explain_term, "get_history": get_history, "open_view": open_view,
        "highlight": highlight, "acknowledge_alarm": acknowledge_alarm}


def run_tool(state: AgentState, name, args):
    """(corrected args, result). Bad arguments come back as {"error": ...}, never as an exception."""
    try:
        fixed = validate(name, args)
    except ToolError as e:
        return dict(args or {}) if isinstance(args, dict) else {}, {"error": str(e)}
    return fixed, IMPL[name](state, **fixed)
