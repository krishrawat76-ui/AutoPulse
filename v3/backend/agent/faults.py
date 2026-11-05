"""The fault library the agent reads with get_fault_info: plain description, likely causes, what to do and how urgent.

Sources: the engine advice in backend/live.py (ENGINE_ADVICE), the rule alerts' actions in autopulse/rules.py, the
fault library's one-line sounds (frontend/src/copy/glossary.js, FAULT_SOUND) and the ladder's action lines. The
words are the dashboard's own, kept plain; "urgency" uses the ladder's rungs.
"""

FAULTS = {
    # ------------------------------------------------------------------ engine sound and vibration
    "knock": {
        "name": "Engine knocking",
        "description": "Fuel is exploding too early instead of burning smoothly. It sounds like a sharp ringing just after the cylinders fire.",
        "causes": ["Fuel with too low an octane rating", "Hard acceleration in a high gear at low engine speed",
                   "Carbon build-up in the cylinders", "An engine running too hot"],
        "what_to_do": ["Ease off. Shift up.", "Fill the recommended octane next time", "Persistent knocking damages pistons: get it checked"],
        "urgency": "moderate",
    },
    "misfire": {
        "name": "Misfiring",
        "description": "One cylinder is not firing reliably, so the engine stumbles once per cycle.",
        "causes": ["A worn spark plug", "A failing ignition coil", "A clogged fuel injector", "An air leak into the intake"],
        "what_to_do": ["Ease off. Get it checked.", "If the check-engine light flashes, stop: unburnt fuel overheats the catalytic converter",
                       "Have the spark plugs, coils and injectors checked"],
        "urgency": "moderate",
    },
    "valve_tick": {
        "name": "Valve ticking",
        "description": "A light click once per engine cycle from the valve gear (tappet or lifter wear).",
        "causes": ["Low engine oil", "Worn tappets or lifters", "Valve clearance out of adjustment"],
        "what_to_do": ["Safe to drive for now", "Check the oil level: low oil makes tappets tick", "Book a valve clearance check"],
        "urgency": "warning",
    },
    "bearing": {
        "name": "Bearing whine",
        "description": "A bearing on a belt-driven part (alternator, idler, water pump) is wearing and makes a growl or whine.",
        "causes": ["A worn alternator, idler or water-pump bearing", "Too much belt tension"],
        "what_to_do": ["Listen for a growl that rises with engine speed",
                       "Have the bearings checked: a seized bearing can throw the belt"],
        "urgency": "warning",
    },
    "belt_squeal": {
        "name": "Belt squealing",
        "description": "The drive belt is slipping on a pulley and squeals.",
        "causes": ["A loose or worn belt", "A wet or glazed belt", "A worn belt tensioner"],
        "what_to_do": ["Check belt tension and wear", "If the belt breaks you lose charging and cooling"],
        "urgency": "warning",
    },
    "imbalance": {
        "name": "Engine shaking",
        "description": "Strong vibration that follows engine speed, like something spinning out of balance.",
        "causes": ["A worn engine mount", "A damaged pulley", "An unbalanced part on the crankshaft"],
        "what_to_do": ["Have the engine mounts and pulleys checked", "Avoid long high-speed runs until then"],
        "urgency": "warning",
    },
    # ------------------------------------------------------------------ hard-limit rules
    "puncture": {
        "name": "Puncture",
        "description": "A tyre is losing air fast.",
        "causes": ["A nail or screw in the tread", "A damaged valve", "A cut in the sidewall"],
        "what_to_do": ["Slow down. Stop safely.", "Slow down gradually, don't brake hard", "Hazard lights on",
                       "Change to the spare or call for help"],
        "urgency": "critical",
    },
    "low_tyre": {
        "name": "Low tyre",
        "description": "A tyre's pressure is below the normal range.",
        "causes": ["A slow leak", "Cold weather lowering the pressure", "Not topped up for a while"],
        "what_to_do": ["Inflate at the next stop.", "Check for a nail if it keeps dropping"],
        "urgency": "warning",
    },
    "oil_pressure": {
        "name": "Oil pressure lost",
        "description": "The engine has lost oil pressure. Without it the engine is damaged within minutes.",
        "causes": ["Very low oil level or an oil leak", "A failed oil pump", "A blocked oil pickup"],
        "what_to_do": ["Stop. Switch off now.", "Do not restart: have it towed or checked where it is"],
        "urgency": "critical",
    },
    "belt_broken": {
        "name": "Belt broken",
        "description": "The drive belt has likely broken, so the battery stops charging and the engine stops being cooled.",
        "causes": ["An old or cracked belt", "A seized pulley bearing", "A failed tensioner"],
        "what_to_do": ["Stop safely.", "Switch the engine off before it overheats"],
        "urgency": "critical",
    },
    "overheating": {
        "name": "Engine overheating",
        "description": "The engine is too hot.",
        "causes": ["Low coolant or a coolant leak", "A stuck thermostat", "A failed radiator fan or water pump"],
        "what_to_do": ["Stop safely. Let it cool.", "Do not open the radiator cap while hot"],
        "urgency": "critical",
    },
    "running_hot": {
        "name": "Running hot",
        "description": "The engine is warmer than normal and rising.",
        "causes": ["Low coolant or a slow leak", "A weak radiator fan", "Heavy load in hot weather"],
        "what_to_do": ["Check the coolant level.", "Turn the AC off and the heater up to take heat away",
                       "Head for a mechanic"],
        "urgency": "warning",
    },
    "battery": {
        "name": "Battery not charging",
        "description": "The alternator is not keeping the battery charged; the car is running on the battery alone.",
        "causes": ["A failing alternator", "A slipping or broken belt", "A loose battery connection"],
        "what_to_do": ["Have the alternator checked.", "Switch off things you don't need (AC blower, rear defogger, seat heaters)"],
        "urgency": "warning",
    },
    "fuel_leak": {
        "name": "Fuel leak",
        "description": "Fuel is going down faster than the engine burns it.",
        "causes": ["A leaking fuel line or seal", "A damaged tank"],
        "what_to_do": ["Stop safely. No flames.", "Do not restart, no smoking"],
        "urgency": "critical",
    },
    "lean_idle": {
        "name": "Lean at idle",
        "description": "The engine is adding extra fuel at idle to make up for extra air.",
        "causes": ["A vacuum leak in an intake hose or gasket"],
        "what_to_do": ["Check for a vacuum leak.", "Book an inspection for the intake hoses and gaskets"],
        "urgency": "none",
    },
    "slow_warmup": {
        "name": "Slow to warm up",
        "description": "The engine is not reaching its normal temperature.",
        "causes": ["A thermostat stuck open"],
        "what_to_do": ["Thermostat may be stuck open.", "Replace the thermostat at the next service"],
        "urgency": "none",
    },
    "low_fuel": {
        "name": "Low fuel",
        "description": "The fuel tank is nearly empty.",
        "causes": ["Not refuelled yet"],
        "what_to_do": ["Refuel soon."],
        "urgency": "none",
    },
}

FAULT_IDS = list(FAULTS)
