"""The fast path (spec 5I §0b): a small deterministic router for the obvious questions. It picks the tools to run
*before* the model is called (the model then only words the answer from their results), the UI actions to take, and
flags off-topic questions and the reply language. Its word lists follow frontend/src/assistant/intents.js.
"""
import re
from dataclasses import dataclass, field

from .tools import VIEWS
from .ladder import ladder

HINGLISH = {"gaadi", "gadi", "theek", "thik", "hai", "kya", "kaisi", "kaise", "kyun", "kyon", "mera", "meri", "abhi", "chal",
            "chalana", "chalau", "batao", "bataiye", "dikhao", "kahan", "kaun", "nahi", "haan", "samasya", "dikkat", "khatra"}
OFF_TOPIC = ["poem", "poetry", "weather", "joke", "song", "lyrics", "recipe", "football", "cricket", "movie", "stock", "bitcoin",
             "news", "homework", "essay", "write code", "python", "capital of", "who won", "president", "prime minister"]
SENSOR_WORDS = {
    "coolant": ["coolant", "temperature", "temp", "overheat", "overheating", "hot", "radiator", "thermostat"],
    "battery": ["battery", "charging", "alternator", "voltage", "volt"],
    "oil_pressure": ["oil"],
    "fuel_level": ["fuel", "petrol", "gas", "tank", "range"],
    "rpm": ["rpm", "revs", "engine speed"],
    "speed": ["how fast", "speed kmh", "km/h", "kmh", "vehicle speed"],
}
TYRE_WORDS = ["tyre", "tyres", "tire", "tires", "puncture", "flat", "wheel", "psi"]
ENGINE_WORDS = ["engine", "sound", "noise", "vibration", "misfire", "knock", "knocking", "tick", "valve", "bearing", "belt",
                "squeal", "imbalance", "orange", "shaking", "detonation", "verdict", "model", "models", "classifier"]
VIEW_WORDS = {  # (tab, view)
    "speed map": ("signature_lab", "speed_map"), "campbell": ("signature_lab", "speed_map"),
    "spectrogram": ("signature_lab", "spectrogram"), "spectrum": ("signature_lab", "spectrum"),
    "waveform": ("signature_lab", "waveform"), "envelope": ("signature_lab", "envelope"), "orders": ("signature_lab", "orders"),
    "crank": ("signature_lab", "crank"), "signature lab": ("signature_lab", None), "health check": ("health_check", None),
    "live drive": ("live_drive", None), "cockpit": ("cockpit", None), "insights": ("insights", None), "evidence": ("evidence", None),
    "wear": ("insights", "wear"), "baseline": ("insights", "baseline"),
    "coolant chart": ("live_drive", "coolant"), "tyre chart": ("live_drive", "tyres"), "battery chart": ("live_drive", "battery"),
}
TERMS = ["deviation", "speed map", "spectrum", "spectrogram", "waveform", "envelope", "orders", "classifier", "fault share",
         "advisory", "knock band", "engine state", "illustrative data", "acknowledge", "guidance", "stethoscope", "health score",
         "crank speed", "engine cycle", "model votes", "obd", "ecu", "svm", "ann", "cnn"]


@dataclass
class Route:
    intent: str = "open"                         # health, alarm, safe, show, sensor, tyres, engine, explain, view, ack, history, offtopic, open
    tools: list = field(default_factory=list)    # [(name, args)] to run before the model
    language: str = "en"
    term: str | None = None


def _has(q, words):
    return any(re.search(rf"(?<!\w){re.escape(w)}(?!\w)", q) for w in words)


def language_of(text):
    if re.search(r"[ऀ-ॿ]", text):
        return "hi"
    words = set(re.findall(r"[a-z]+", text.lower()))
    return "hi" if len(words & HINGLISH) >= 2 else "en"


def route(question, latest, context=None):
    """The tools to run first, and the intent, for one question. `latest` is the live frame (None without a car)."""
    q = " ".join(re.findall(r"[a-z0-9.]+|[ऀ-ॿ]+", question.lower()))
    lang = language_of(question)
    L = ladder(latest)
    alerts = [a for a in (L["alerts"] if L else []) if a["rung"] != "none"]
    top = alerts[0] if alerts else None
    engine_on = bool(latest and (latest.get("engine") or {}).get("state") not in (None, "off"))
    r = Route(language=lang)

    if _has(q, OFF_TOPIC):
        r.intent = "offtopic"
        return r
    if _has(q, ["acknowledge", "ack", "dismiss", "silence"]):
        r.intent, r.tools = "ack", [("get_alarms", {})]
        if top:
            r.tools.append(("acknowledge_alarm", {"alarm_id": top["raw"]}))
        return r
    view = next(((t, v) for w, (t, v) in VIEW_WORDS.items() if w in q), None)
    defining = re.match(r"^(what is|what s|whats|what are|what does|define|meaning of|explain|how does|how do i read)\b", q)
    if re.search(r"\b\d+(\.\d+)?\s*(out of|of|/)\s*\d+(\.\d+)?\b", q) or (defining and _has(q, ["deviation", "3.5"])):
        r.intent, r.term = "explain", "deviation"
        r.tools = [("get_engine_verdict", {}), ("explain_term", {"term": "deviation"})]
        return r
    if _has(q, ["show me", "open", "where is", "where s", "point", "dikhao", "kahan"]) and (view or not defining):
        if view and not _has(q, ["problem", "fault", "issue"]):
            r.intent = "view"
            r.tools = [("open_view", {"tab": view[0], **({"view": view[1]} if view[1] else {})})]
            if view[1] or view[0] == "signature_lab":
                r.term = view[1] or "spectrum"
            return r
        r.intent, r.tools = "show", [("get_alarms", {})]
        zone = None
        if top and top.get("where"):
            w = top["where"]
            zone = {"front-left tyre": "tyre_fl", "front-right tyre": "tyre_fr", "rear-left tyre": "tyre_rl",
                    "rear-right tyre": "tyre_rr"}.get(w, w if w in ("engine", "cooling", "battery", "fuel") else None)
        if zone:
            r.tools.append(("highlight", {"zone": zone}))
        elif engine_on and (latest.get("engine") or {}).get("fault") not in (None, "healthy", "unsure"):
            r.tools += [("highlight", {"zone": "engine"}), ("open_view", {"tab": "signature_lab", "view": "diagnosis"})]
        return r
    if _has(q, ["this chart", "this graph", "this plot", "this view", "this screen", "this page", "looking at", "this one",
                "yeh kya", "ye kya"]) and context and (context.get("view") or context.get("tab")):
        cv = context.get("view") or context.get("tab")
        label = VIEWS["tabs"].get(context.get("tab") or "", {}).get("views", {}).get(cv) or VIEWS["tabs"].get(cv, {}).get("label") or cv
        label = re.sub(r"\s+(chart|and guidance)$", "", label)
        r.intent, r.term, r.tools = "explain", label, [("explain_term", {"term": label})]
        return r
    if defining:
        term = next((t for t in TERMS if t in q), None)
        if term:
            r.intent, r.term, r.tools = "explain", term, [("explain_term", {"term": term})]
            if view and view[1]:                 # a chart is easier to see than to read: open it too
                r.tools.append(("open_view", {"tab": view[0], "view": view[1]}))
            return r
    if _has(q, ["what does this alarm", "this alarm", "this alert", "the alarm", "the alert", "alarm", "alert", "warning",
                "what should i do", "what do i do", "what now", "next step"]):
        r.intent, r.tools = "alarm", [("get_alarms", {})]
        if top and top.get("fault"):
            r.tools.append(("get_fault_info", {"fault_id": top["fault"]}))
        return r
    if _has(q, ["safe to drive", "safe to keep driving", "keep driving", "can i drive", "okay to drive", "ok to drive", "chalana", "chala"]):
        r.intent, r.tools = "safe", [("get_status", {}), ("get_alarms", {})]
        if top and top.get("fault"):
            r.tools.append(("get_fault_info", {"fault_id": top["fault"]}))
        return r
    if _has(q, TYRE_WORDS):
        r.intent, r.tools = "tyres", [("get_alarms", {})]
        bad = [a["where"] for a in alerts if (a.get("where") or "").endswith("tyre")]
        name = {"front-left tyre": "tyre_fl", "front-right tyre": "tyre_fr", "rear-left tyre": "tyre_rl", "rear-right tyre": "tyre_rr"}
        r.tools += [("get_sensor", {"name": name[w], "seconds": 300}) for w in bad[:2]] or [("get_sensor", {"name": "tyre_fl", "seconds": 60})]
        return r
    for sensor, words in SENSOR_WORDS.items():
        if _has(q, words):
            r.intent, r.tools = "sensor", [("get_sensor", {"name": sensor, "seconds": 300})]
            return r
    if _has(q, ENGINE_WORDS):
        r.intent, r.tools = "engine", [("get_engine_verdict", {})]
        fault = (latest or {}).get("engine", {}).get("fault")
        if fault not in (None, "healthy", "unsure"):
            r.tools.append(("get_fault_info", {"fault_id": fault}))
        return r
    if _has(q, ["what happened", "history", "recently", "earlier", "last few minutes"]):
        r.intent, r.tools = "history", [("get_history", {})]
        return r
    if view:
        r.intent, r.tools = "view", [("open_view", {"tab": view[0], **({"view": view[1]} if view[1] else {})})]
        return r
    if _has(q, ["ok", "okay", "fine", "healthy", "health", "status", "problem", "wrong", "car", "theek", "thik", "gaadi", "gadi",
                "check before", "long drive", "trip"]) or lang == "hi":
        r.intent = "health"
        r.tools = [("get_status", {}), ("get_alarms", {})] + ([("get_engine_verdict", {})] if engine_on else [])
        return r
    return r                                     # "open": the model decides, with the snapshot already in hand
