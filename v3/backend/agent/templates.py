"""Answers built from the data alone (spec 5I §0b). Used when the model is not loaded (the mock), when the number check
fails twice, and when the 20 s budget runs out. They follow the system prompt's rules: answer first, then why, then
what to do; plain words; at most about 80 words; every number from a tool; illustrative data called illustrative; never
"definitely safe"; a critical alarm repeats its action line and suggests a mechanic.
"""


def _first(results, name):
    v = results.get(name)
    return v[0] if isinstance(v, list) else v


def _all(results, name):
    v = results.get(name)
    return v if isinstance(v, list) else ([v] if v else [])


def _illustrative(*objs):
    return any(isinstance(o, dict) and o.get("data") == "illustrative" for o in objs)


ILLUSTRATIVE = " (This is illustrative data, not a real car.)"
NO_CAR = "No vehicle is streaming right now, so I can't see any readings. Pair a vehicle and ask again."
DECLINE = "Sorry, I can only help with this car, its data and how AutoPulse works."
DECLINE_HI = "माफ़ कीजिए, मैं सिर्फ़ इस गाड़ी, उसके डेटा और AutoPulse के बारे में मदद कर सकता हूँ।"
DECLINE_HINGLISH = "Maaf kijiye, main sirf is gaadi, uske data aur AutoPulse ke baare mein madad kar sakta hoon."


def _devanagari(text):
    return any("\u0900" <= ch <= "\u097f" for ch in text or "")


def _alarm_line(a):
    sev = {"critical": "critical", "moderate": "moderate", "warning": "warning", "advisory": "advisory", "note": "note"}[a["severity"]]
    return f"{a['what']} ({sev} alarm). {a['action']}"


def _critical_tail(alarms):
    crit = next((a for a in alarms if a["severity"] == "critical"), None)
    return f" {crit['action']} Then have a mechanic look at it." if crit else ""


def template_answer(route, results, question=""):
    intent = route.intent
    if intent == "offtopic":
        if route.language == "hi":
            return DECLINE_HI if _devanagari(question) else DECLINE_HINGLISH
        return DECLINE
    status = _first(results, "get_status")
    alarms_r = _first(results, "get_alarms")
    if any(isinstance(r, dict) and r.get("available") is False for r in (status, alarms_r)):
        return NO_CAR
    alarms = (alarms_r or {}).get("open_alarms", [])
    open_alarms = [a for a in alarms if a["severity"] != "note"]
    verdict = _first(results, "get_engine_verdict")
    fault = _first(results, "get_fault_info")
    tail = ILLUSTRATIVE if _illustrative(status, verdict, *_all(results, "get_sensor")) else ""

    if intent == "ack":
        ack = _first(results, "acknowledge_alarm")
        if not ack or ack.get("error"):
            return "There is no open alarm to acknowledge right now."
        if ack.get("already_acknowledged"):
            return f"{ack['alarm']} is already acknowledged. It stays listed until the problem clears."
        return f"Do you want to acknowledge {ack['alarm']}? Press the Acknowledge button below to confirm. It stays listed until the problem clears."

    if intent == "view":
        opened = _first(results, "open_view") or {}
        term = _first(results, "explain_term")
        what = f" {term['plain']}" if term and term.get("found") else ""
        return f"I've opened the {opened.get('opened', 'view')}.{what}".strip()

    if intent == "show":
        hl, ov = _first(results, "highlight"), _first(results, "open_view")
        if not open_alarms and not hl:
            return "There is no problem to show right now: no alarms are open."
        where = hl["highlighted"] if hl else open_alarms[0].get("where") or "the part"
        extra = f" and opened the {ov['opened']}" if ov else ""
        a = open_alarms[0] if open_alarms else None
        tail_ = " Then have a mechanic look at it." if a and a["severity"] == "critical" else _critical_tail(open_alarms)
        return (f"I've pointed at the {where}{extra}." + (f" {_alarm_line(a)}" if a else "") + tail_).strip()

    if intent == "explain":
        term = _first(results, "explain_term")
        if route.term == "deviation" and verdict and verdict.get("deviation"):
            d = verdict["deviation"]
            if d.get("value") is None:
                return "The engine is off, so there is no deviation to read right now."
            state = "above" if d["value"] > d["line"] else "below"
            meaning = ("The car sounds a little different from its own normal: worth a look, but on its own it only raises an advisory."
                       if state == "above" else "The car sounds like its own normal.")
            return (f"{d['value']} out of {d['line']} is the deviation: how different the engine sounds from this car's own healthy normal. "
                    f"It is {state} the {d['line']} line. {meaning}{tail}")
        if term and term.get("found"):
            opened = _first(results, "open_view")
            return f"{term['term']}: {term['plain']}" + (f" I've opened the {opened['opened']} so you can see it." if opened else "")
        if route.term:
            return f"That's the {route.term}. I have no glossary entry for it yet: ask me about something on it, like a number or a colour."
        return "I couldn't find that word in the dashboard's glossary."

    if intent in ("alarm", "safe", "tyres"):
        if not open_alarms:
            base = "No alarms are open right now."
            if intent == "safe" and status:
                base += f" The health score is {status['health_score']}. Nothing is flagged, but keep an eye on the dashboard and the road."
            if intent == "tyres":
                s = _first(results, "get_sensor")
                if s:
                    base = f"No tyre alarms. The {s['sensor'].lower()} reads {s['now']} {s['unit']} (normal {s['normal_range'][0]}–{s['normal_range'][1]})."
            return base + tail
        a = open_alarms[0]
        out = _alarm_line(a)
        if intent == "tyres":
            for s in _all(results, "get_sensor"):
                out += f" The {s['sensor'].lower()} is at {s['now']} {s['unit']}, {s['trend']} (normal {s['normal_range'][0]}–{s['normal_range'][1]})."
        if fault and intent == "alarm":
            out += f" {fault['what_it_is']}"
        if intent == "safe":
            if a["severity"] == "critical":
                out = f"No. {out} Stop as soon as it is safe. Then have a mechanic look at it."
            else:
                out = f"{out} You can usually keep going carefully, but I can't promise it is safe; get it checked soon."
            return out + tail
        return out + _critical_tail(open_alarms if a["severity"] != "critical" else []) + (" Then have a mechanic look at it." if a["severity"] == "critical" else "") + tail

    if intent == "sensor":
        s = _first(results, "get_sensor")
        if not s or s.get("error"):
            return "I couldn't read that sensor."
        word = {"normal": "inside its normal range", "low": "below its normal range", "high": "above its normal range"}[s["state"]]
        return (f"The {s['sensor'].lower()} is {s['now']} {s['unit']}, {word} ({s['normal_range'][0]}–{s['normal_range'][1]}). "
                f"Over the last {s['last_seconds']} seconds it stayed between {s['min']} and {s['max']} and is {s['trend']}.{tail}")

    if intent == "engine":
        if not verdict:
            return "I couldn't read the engine verdict."
        if verdict.get("engine") == "off":
            return "The engine is off, so there is nothing to listen to."
        if verdict.get("fault_id"):
            top = verdict["top_classes"][0]
            out = (f"The engine models hear {verdict['verdict'].lower()}: {top['share_pct']}% of the vote. That is why the engine is orange."
                   if verdict["fault_id"] in ("knock", "misfire") else f"The engine models hear {verdict['verdict'].lower()}.")
            if fault:
                out += f" {fault['what_it_is']} {fault['what_to_do'][0]}"
            return out + tail
        d = verdict["deviation"]
        if verdict.get("advisory_only"):
            return (f"The engine sounds a bit different from its own normal (deviation {d['value']} of {d['line']}), but no fault is "
                    f"recognised. This is advisory only: worth a look, not a failure.{tail}")
        return f"The engine sounds normal. Its deviation is {d['value']} of {d['line']}, inside this car's normal.{tail}"

    if intent == "history":
        h = _first(results, "get_history") or {}
        ev = h.get("events", [])
        if not ev:
            return h.get("message", "Nothing happened recently.")
        last = ev[-3:]
        return "Recently: " + "; ".join(f"{e['what']} {e['change']} {e['minutes_ago']} min ago" for e in last) + "."

    # health, and anything open
    if status:
        if route.language == "hi" and not _devanagari(question):      # Hinglish: answer in Roman letters too
            if not open_alarms:
                return f"Haan, abhi sab theek dikh raha hai. Health score {status['health_score']} hai aur koi alarm nahi hai." + (" (Yeh demo data hai.)" if tail else "")
            return f"Abhi ek problem hai: {open_alarms[0]['what']}. {open_alarms[0]['action']}" + (" Phir kisi mechanic ko dikhaiye." if open_alarms[0]["severity"] == "critical" else "")
        if route.language == "hi":
            if not open_alarms:
                return f"हाँ, अभी सब ठीक दिख रहा है। हेल्थ स्कोर {status['health_score']} है और कोई अलार्म नहीं है।" + (" (यह डेमो डेटा है।)" if tail else "")
            return f"अभी एक समस्या है: {open_alarms[0]['what']}। {open_alarms[0]['action']}" + (" फिर किसी मैकेनिक को दिखाइए।" if open_alarms[0]["severity"] == "critical" else "")
        if not open_alarms:
            eng = ""
            if verdict and verdict.get("advisory_only"):
                eng = " The engine sounds a bit different from its normal: advisory only, worth a look."
            return f"Yes, it looks fine right now. The health score is {status['health_score']} and no alarms are open.{eng}{tail}"
        a = open_alarms[0]
        more = f" {len(open_alarms) - 1} more alarm{'s' if len(open_alarms) > 2 else ''} open." if len(open_alarms) > 1 else ""
        return (f"Not quite: {a['what']}. {a['action']}{more} The health score is {status['health_score']}."
                + (" Then have a mechanic look at it." if a["severity"] == "critical" else "") + tail)
    return "I can help with this car's health, alarms, sensors, the engine verdict and the dashboard's charts."
