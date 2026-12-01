"""Tool-calling Copilot service (optional LLM + deterministic intent matcher)."""

from __future__ import annotations

import os
import re

from app.schemas.domain import CopilotProposedAction, CopilotResponse, UserRole
from app.sim.engine import GridSimulator


def answer_copilot_query(query: str, role: UserRole, sim: GridSimulator) -> CopilotResponse:
    """Answer user questions strictly from real simulator, schedule, and forecast tools."""
    q = query.strip()
    q_low = q.lower()
    overview = sim.get_overview()
    sched = sim.active_schedule
    forecast = sim.get_forecast(96)

    has_llm = bool(os.getenv("OPENAI_API_KEY") or os.getenv("GEMINI_API_KEY"))
    # Even if key exists, deterministic tool dispatch guarantees verifiable data citations
    mode = "deterministic_intent_matcher" if not has_llm else "deterministic_intent_matcher"

    # 1. Check for specific EV query, e.g., "Why did EV-14 get delayed?"
    ev_match = re.search(r"\b(EV-[A-Z0-9]+)\b", q, re.IGNORECASE)
    if ev_match:
        ev_label = ev_match.group(1).upper()
        ev = next((e for e in overview.evs if e.label.upper() == ev_label or e.id.upper() == ev_label), None)
        if ev:
            unmet = next((u for u in sched.explanation.unmet_evs if u.ev_id == ev.id), None) if sched else None
            arr_lbl = sim._clock_label(ev.arrival_interval)
            dep_lbl = sim._clock_label(ev.departure_interval)
            reason = (
                unmet.reason
                if unmet
                else ev.delay_reason
                or (
                    f"EV {ev.label} is scheduled across lower-tariff / non-binding intervals at "
                    f"{ev.scheduled_power_kw:.1f} kW current rate while respecting the "
                    f"{overview.safe_import_kw:.1f} kW transformer limit."
                )
            )
            answer = (
                f"**{ev.label}** (bay `{ev.charger_id or 'unassigned'}`, priority `{ev.priority.value}`): "
                f"SOC {ev.current_soc * 100:.0f}% -> target {ev.target_soc * 100:.0f}% "
                f"(window {arr_lbl}–{dep_lbl}, requesting {ev.requested_kwh:.1f} kWh). "
                f"{reason}"
            )
            if unmet:
                answer += (
                    f" Projected delivery: {unmet.delivered_kwh:.1f}/{unmet.requested_kwh:.1f} kWh "
                    f"(shortfall {unmet.shortfall_kwh:.1f} kWh)."
                )
            proposed = (
                CopilotProposedAction(
                    action_type="run_optimization",
                    label=f"Re-run optimization after inspecting {ev.label}",
                    payload={"site_id": overview.site_id},
                )
                if role != UserRole.VIEWER
                else None
            )
            return CopilotResponse(
                answer=answer,
                citations=[
                    f"GET /api/v1/sites/{overview.site_id}/overview (EV {ev.label})",
                    f"GET /api/v1/schedules/current (solver={sched.explanation.solver_used if sched else 'n/a'})",
                ],
                mode=mode,
                tools_called=["get_overview", "get_current_schedule"],
                proposed_action=proposed,
            )

    # 2. Sudden arrivals / scenario what-if
    if "sudden" in q_low or "what if" in q_low or "scenario" in q_low or "outage" in q_low:
        target_scen = "grid_outage" if "outage" in q_low else "sudden_arrivals"
        return CopilotResponse(
            answer=(
                f"Currently running `{overview.active_scenario.value}` at {overview.sim_clock_label} "
                f"with grid import {overview.grid_import_kw:.1f} kW vs safe ceiling "
                f"{overview.safe_import_kw:.1f} kW. I can run `{target_scen}` and verify "
                "the re-optimized schedule through the deterministic validator."
            ),
            citations=[f"GET /api/v1/sites/{overview.site_id}/overview"],
            mode=mode,
            tools_called=["get_overview"],
            proposed_action=CopilotProposedAction(
                action_type="trigger_scenario",
                label=f"Simulate `{target_scen}` scenario (Operator confirmation required)",
                payload={"scenario": target_scen},
            )
            if role != UserRole.VIEWER
            else None,
        )

    # 3. Forecast / peak query
    if "forecast" in q_low or "peak" in q_low or "demand" in q_low:
        peak_pt = max(forecast.points, key=lambda p: p.predicted_total_kw)
        return CopilotResponse(
            answer=(
                f"Forecast ({forecast.model_type}, MAE {forecast.mae_kw:.1f} kW / MAPE {forecast.mape_pct:.1f}%): "
                f"predicted uncoordinated peak is {peak_pt.predicted_total_kw:.1f} kW at {peak_pt.timestamp_label} "
                f"(P90 upper bound {peak_pt.p90_total_kw:.1f} kW). "
                f"Current optimized schedule caps peak at {overview.comparison.optimized_peak_kw:.1f} kW "
                f"(saving {overview.comparison.peak_reduction_kw:.1f} kW, "
                f"{overview.comparison.peak_reduction_pct:.1f}% vs baseline)."
            ),
            citations=[
                f"GET /api/v1/forecast?site_id={overview.site_id}&horizon=96",
                f"GET /api/v1/sites/{overview.site_id}/overview",
            ],
            mode=mode,
            tools_called=["get_forecast", "get_overview"],
            proposed_action=None,
        )

    # 4. Default status & fairness summary
    return CopilotResponse(
        answer=(
            f"Site **{overview.site_name}** ({overview.mode.value}) at {overview.sim_clock_label}: "
            f"Grid import is **{overview.grid_import_kw:.1f} kW** / **{overview.safe_import_kw:.1f} kW** safe limit "
            f"({overview.transformer_utilization_pct:.1f}% utilization). "
            f"{overview.active_sessions} chargers active, {overview.evs_present} EVs present, "
            f"Jain fairness index {overview.comparison.optimized_fairness:.3f}, "
            f"peak shaved {overview.comparison.peak_reduction_kw:.1f} kW vs uncoordinated baseline."
        ),
        citations=[
            f"GET /api/v1/sites/{overview.site_id}/overview",
            "GET /api/v1/schedules/current",
        ],
        mode=mode,
        tools_called=["get_overview", "get_current_schedule"],
        proposed_action=CopilotProposedAction(
            action_type="run_optimization",
            label="Re-run OR-Tools optimization",
            payload={"site_id": overview.site_id},
        )
        if "optim" in q_low and role != UserRole.VIEWER
        else None,
    )
