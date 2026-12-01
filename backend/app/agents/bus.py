"""In-process multi-agent event bus (ChargerAgent, SiteAgent, EnergyAgent)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from app.schemas.domain import SimEvent


class AgentEventBus:
    """Publishes concrete agent coordination messages visible in the Event Log."""

    def __init__(self, max_events: int = 120) -> None:
        self._events: list[SimEvent] = []
        self._max = max_events
        self._seq = 0

    def publish(
        self,
        agent: str,
        severity: Literal["info", "warn", "crit"],
        title: str,
        detail: str,
        interval_idx: int,
    ) -> SimEvent:
        self._seq += 1
        evt = SimEvent(
            id=f"evt-{self._seq:04d}",
            timestamp=datetime.now(timezone.utc).isoformat(),
            interval_idx=interval_idx,
            agent=agent,
            severity=severity,
            title=title,
            detail=detail,
            acknowledged=False,
        )
        self._events.insert(0, evt)
        if len(self._events) > self._max:
            self._events = self._events[: self._max]
        return evt

    def list_events(self) -> list[SimEvent]:
        return list(self._events)

    def acknowledge(self, event_id: str) -> bool:
        for evt in self._events:
            if evt.id == event_id:
                evt.acknowledged = True
                return True
        return False

    def clear(self) -> None:
        self._events.clear()
        self._seq = 0
