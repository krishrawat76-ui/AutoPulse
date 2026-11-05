"""What happened recently, for get_history: alarms raised and cleared, faults confirmed and cleared, service marks.

LiveHub calls `observe(frame)` once per processed frame and `serviced()` on Mark serviced (backend/app.py wires both).
Kept in memory, last 15 minutes, by the frame's clock and by wall time.
"""
import time
from collections import deque

KEEP_S = 15 * 60


class EventLog:
    def __init__(self, now=time.time):
        self.now = now
        self.events = deque(maxlen=500)
        self.open = {}                        # alert title -> (first seen wall time, severity)
        self.fault = None
        self.car = None

    def _add(self, kind, what, **extra):
        self.events.append({"at": self.now(), "event": kind, "what": what, **extra})

    def observe(self, frame):
        if not frame:
            return
        car = f"{frame.get('vehicle', {}).get('car_type')}/{frame.get('vehicle', {}).get('unit')}"
        if car != self.car:                   # a different car: its own history
            self.events.clear(); self.open.clear(); self.fault = None; self.car = car
        titles = {a["title"]: a.get("severity") for a in frame.get("alerts") or []}
        for t, sev in titles.items():
            if t not in self.open:
                self.open[t] = (self.now(), sev)
                self._add("alarm", t, change="raised", severity=sev)
        for t in [t for t in self.open if t not in titles]:
            del self.open[t]
            self._add("alarm", t, change="cleared")
        eng = frame.get("engine") or {}
        fault = eng.get("fault") if eng.get("fault") not in (None, "healthy", "unsure") else None
        if fault != self.fault:
            if fault:
                self._add("fault", fault, change="confirmed")
            elif self.fault:
                self._add("fault", self.fault, change="cleared")
            self.fault = fault

    def serviced(self):
        self._add("service", "marked serviced", change="marked")

    def since(self, title):
        """Wall time an open alarm was first seen (None if not open)."""
        return self.open.get(title, (None,))[0]

    def recent(self, event="all", minutes=15):
        cut = self.now() - min(15, max(1, minutes)) * 60
        return [e for e in self.events if e["at"] >= cut and (event == "all" or e["event"] == event)]
