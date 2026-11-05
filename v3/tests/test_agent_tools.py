"""Spec 5I §2: the agent's tools, from fixtures. Shapes, units, argument correction, and that acknowledge only asks."""
import json
import time

import pytest

from backend.agent import fixtures as F
from backend.agent.events import EventLog
from backend.agent.ladder import ladder
from backend.agent.numbers import allowed_numbers, numbers_in, unknown_numbers
from backend.agent.router import language_of, route
from backend.agent.tools import (ACTION_TOOLS, READ_TOOLS, SENSORS, TOOL_SCHEMAS, AgentState, ToolError, run_tool,
                                 tool_label, validate)


def state(kind="healthy", **ctx):
    return AgentState(F.frame(kind), F.history(kind), EventLog(), ctx, time.time())


# ------------------------------------------------------------------ schemas
def test_every_tool_has_a_strict_schema():
    names = [s["function"]["name"] for s in TOOL_SCHEMAS]
    assert sorted(names) == sorted(READ_TOOLS + ACTION_TOOLS)
    for s in TOOL_SCHEMAS:
        p = s["function"]["parameters"]
        assert p["type"] == "object" and p["additionalProperties"] is False
        for prop in p["properties"].values():
            assert "enum" in prop or prop["type"] in ("integer", "string")
    json.dumps(TOOL_SCHEMAS)                                     # serialisable for Ollama


# ------------------------------------------------------------------ read tools
@pytest.mark.parametrize("kind,score,severity", [("healthy", 96, "healthy"), ("knock", 61, "moderate"),
                                                 ("puncture", 40, "critical"), ("low_tyre", 84, "warning"), ("off", 100, "healthy")])
def test_get_status(kind, score, severity):
    _, r = run_tool(state(kind), "get_status", {})
    assert r["health_score"] == score and r["severity"] == severity
    assert r["data"] == "illustrative"
    assert r["engine"] == ("off" if kind == "off" else "on")
    assert set(r) >= {"headline", "rpm", "speed_kph", "car"}


def test_get_alarms_shape_and_ack():
    _, r = run_tool(state("puncture"), "get_alarms", {})
    a = r["open_alarms"][0]
    assert r["count"] == 1
    assert a["severity"] == "critical" and a["action"] == "Slow down. Stop safely." and a["where"] == "front-left tyre"
    assert a["acknowledged"] is False and a["fault_id"] == "puncture"
    _, r = run_tool(state("puncture", acked=[a["id"]]), "get_alarms", {})
    assert r["open_alarms"][0]["acknowledged"] is True
    _, r = run_tool(state("healthy"), "get_alarms", {})
    assert r == {"open_alarms": [], "count": 0, "message": "No alarms are open."}


def test_get_alarms_since_from_event_log():
    s = state("knock")
    t = [1000.0]
    s.events = EventLog(now=lambda: t[0])
    s.events.observe(s.latest)
    t[0] += 90
    s.now = t[0]
    _, r = run_tool(s, "get_alarms", {})
    assert r["open_alarms"][0]["since_seconds"] == 90


def test_get_sensor_puncture_trend():
    _, r = run_tool(state("puncture"), "get_sensor", {"name": "tyre_fl", "seconds": 300})
    assert r["sensor"] == "Front-left tyre" and r["unit"] == "psi" and r["normal_range"] == [30, 36]
    assert r["now"] == 18 and r["state"] == "low" and r["trend"] == "falling" and r["max"] == 33
    assert r["last_seconds"] == 300


@pytest.mark.parametrize("name", list(SENSORS))
def test_get_sensor_every_sensor(name):
    _, r = run_tool(state("healthy"), "get_sensor", {"name": name})
    assert r["unit"] and r["state"] in ("normal", "low", "high") and r["trend"] in ("steady", "rising", "falling")
    assert r["min"] <= r["now"] <= r["max"] or r["last_seconds"] >= 1


def test_get_engine_verdict():
    _, r = run_tool(state("knock"), "get_engine_verdict", {})
    assert r["fault_id"] == "knock" and r["top_classes"][0] == {"class": "Knock", "share_pct": 93}
    assert r["classifier"]["confirmed"] and r["deviation"]["line"] == 3.5 and r["advisory_only"] is False
    _, r = run_tool(state("healthy"), "get_engine_verdict", {})
    assert r["fault_id"] is None and r["verdict"] == "Sounds normal"
    _, r = run_tool(state("off"), "get_engine_verdict", {})
    assert r["engine"] == "off"


def test_get_fault_info_and_explain_term():
    _, r = run_tool(state(), "get_fault_info", {"fault_id": "knock"})
    assert r["name"] and r["what_it_is"] and r["what_to_do"] and r["urgency"]
    _, r = run_tool(state(), "explain_term", {"term": "deviation"})
    assert r["found"] and r["plain"]
    _, r = run_tool(state(), "explain_term", {"term": "flux capacitor"})
    assert r["found"] is False


def test_get_history_events():
    t = [0.0]
    log = EventLog(now=lambda: t[0])
    log.observe(F.frame("healthy"))
    t[0] = 60
    log.observe(F.frame("knock"))
    t[0] = 180
    log.observe(F.frame("healthy"))
    log.serviced()
    s = AgentState(F.frame("healthy"), F.history("healthy"), log, {}, 240)
    _, r = run_tool(s, "get_history", {})
    kinds = [(e["event"], e["change"]) for e in r["events"]]
    assert ("alarm", "raised") in kinds and ("alarm", "cleared") in kinds and ("fault", "confirmed") in kinds
    assert ("service", "marked") in kinds
    _, r = run_tool(s, "get_history", {"event": "alarm"})
    assert {e["event"] for e in r["events"]} == {"alarm"}


def test_no_car():
    s = AgentState(None, [], EventLog(), {}, time.time())
    for name in ("get_status", "get_alarms", "get_engine_verdict"):
        assert run_tool(s, name, {})[1]["available"] is False


# ------------------------------------------------------------------ validation and correction
def test_validate_corrects_near_misses():
    assert validate("get_sensor", {"name": "tire_fl", "seconds": 3600}) == {"name": "tyre_fl", "seconds": 900}
    assert validate("get_sensor", {"name": "temperature"}) == {"name": "coolant"}
    assert validate("open_view", {"tab": "signature lab", "view": "speed map"}) == {"tab": "signature_lab", "view": "speed_map"}
    assert validate("open_view", {"tab": "cockpit", "view": "spectrum"})["tab"] == "signature_lab"   # moved to its own tab
    assert validate("get_status", {"bogus": 1}) == {}


def test_validate_rejects():
    with pytest.raises(ToolError):
        validate("get_sensor", {"name": "flux"})
    with pytest.raises(ToolError):
        validate("get_sensor", {})
    with pytest.raises(ToolError):
        validate("launch_rockets", {})
    _, r = run_tool(state(), "get_sensor", {"name": "flux"})
    assert "error" in r                                         # an error the model can read, not an exception


# ------------------------------------------------------------------ actions
def test_open_view_and_highlight_return_actions():
    _, r = run_tool(state(), "open_view", {"tab": "signature_lab", "view": "speed_map"})
    assert r["action"] == {"type": "open_view", "tab": "signature_lab", "view": "speed_map"} and r["opened"]
    _, r = run_tool(state(), "highlight", {"zone": "tyre_fl"})
    assert r["action"] == {"type": "highlight", "zone": "tyre_fl"} and r["seconds"] == 3


def test_acknowledge_never_acknowledges_by_itself():
    s = state("puncture")
    before = json.dumps(s.latest, sort_keys=True)
    _, r = run_tool(s, "acknowledge_alarm", {"alarm_id": "Rapid pressure loss - front-left tyre"})
    assert r["needs_confirmation"] is True and r["action"]["type"] == "confirm_acknowledge"
    assert "acknowledged" not in r                              # it asks; only the person's click acknowledges
    assert json.dumps(s.latest, sort_keys=True) == before and not s.context.get("acked")
    _, again = run_tool(s, "get_alarms", {})
    assert again["open_alarms"][0]["acknowledged"] is False
    _, r = run_tool(state("puncture", acked=["Rapid pressure loss - front-left tyre"]), "acknowledge_alarm", {"alarm_id": "puncture"})
    assert r.get("already_acknowledged") is True and "action" not in r
    _, r = run_tool(state("healthy"), "acknowledge_alarm", {"alarm_id": "anything"})
    assert "error" in r


def test_tool_labels():
    assert tool_label("get_sensor", {"name": "tyre_fl"}).startswith("Checking")
    assert tool_label("get_engine_verdict", {})


# ------------------------------------------------------------------ ladder, router, numbers
def test_ladder_rungs():
    assert ladder(F.frame("healthy"))["rung"] == "none"
    assert ladder(F.frame("knock"))["headline"] == "Drive moderately"
    assert ladder(F.frame("puncture"))["headline"] == "Stop safely"
    assert ladder(F.frame("low_tyre"))["rung"] == "warning"


@pytest.mark.parametrize("q,kind,intent,tools", [
    ("Is my car OK?", "healthy", "health", {"get_status", "get_alarms"}),
    ("Is it safe to keep driving?", "puncture", "safe", {"get_alarms"}),
    ("Show me where the problem is.", "puncture", "show", {"highlight"}),
    ("What does this alarm mean?", "knock", "alarm", {"get_alarms", "get_fault_info"}),
    ("Open the speed map", "healthy", "view", {"open_view"}),
    ("Acknowledge the alarm", "puncture", "ack", {"acknowledge_alarm"}),
    ("Write me a poem", "healthy", "offtopic", set()),
    ("What's the coolant temperature?", "healthy", "sensor", {"get_sensor"}),
])
def test_router(q, kind, intent, tools):
    r = route(q, F.frame(kind), {})
    assert r.intent == intent
    assert tools <= {n for n, _ in r.tools}


def test_language():
    assert language_of("मेरी गाड़ी ठीक है?") == "hi"
    assert language_of("meri gaadi theek hai kya") == "hi"
    assert language_of("Is my car OK?") == "en"


def test_number_check():
    assert numbers_in("OBD-II code P0300, 1× order, 0.5x, 2nd gear, 5.5-8 kHz, -8 %.") == [5.5, 8.0, -8.0]
    allowed = allowed_numbers({"now": 18, "normal_range": [30, 36], "share": 0.93}, "within 5 minutes")
    assert unknown_numbers("The tyre is at 18 psi (normal 30–36), 93% sure, 5 minutes.", allowed) == []
    assert unknown_numbers("The tyre is at 21 psi.", allowed) == [21.0]
    assert unknown_numbers("Thousands: 1,800 rpm.", allowed_numbers("1,800")) == []
