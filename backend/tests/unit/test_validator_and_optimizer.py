import ast
from pathlib import Path

from app.schemas.domain import ChargerStatus, SiteMode, SiteSettings
from app.sim.engine import GridSimulator
from app.validator.safety import validate_schedule


def test_validator_has_no_optimizer_imports() -> None:
    """Architectural boundary: pure validator MUST NOT import app.optimize."""
    safety_path = Path(__file__).resolve().parents[2] / "app" / "validator" / "safety.py"
    tree = ast.parse(safety_path.read_text(encoding="utf-8"))
    imported: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imported.extend(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            imported.append(node.module)
    assert not any("optimize" in mod for mod in imported), f"Forbidden import in safety.py: {imported}"


def test_validator_rejects_over_limit_and_preserves_last_approved() -> None:
    sim = GridSimulator()
    last_good = sim.active_schedule
    assert last_good is not None
    assert last_good.validation.approved is True

    # Construct an invalid copy exceeding safe_import_kw
    bad = last_good.model_copy(deep=True)
    bad.intervals[0].ev_allocations[sim.evs[0].id] = 500.0
    bad.intervals[0].ev_charging_kw += 500.0
    bad.intervals[0].grid_import_kw += 500.0

    accepted = sim.inject_candidate_schedule(bad)
    assert accepted is False
    assert bad.validation.approved is False
    assert any("exceeds" in v for v in bad.validation.violations)
    assert sim.active_schedule is last_good


def test_validator_rejects_faulted_charger_power() -> None:
    sim = GridSimulator()
    sim.chargers[0].status = ChargerStatus.FAULTED
    bad = sim.active_schedule.model_copy(deep=True)  # type: ignore[union-attr]
    bad.intervals[72].charger_allocations[sim.chargers[0].id] = 7.4
    res = validate_schedule(bad, sim.chargers, sim.evs, sim.battery, sim.settings)
    assert res.approved is False
    assert any("faulted/offline" in v for v in res.violations)


def test_it_park_100_evs_optimizer_under_2s() -> None:
    sim = GridSimulator()
    sim.reset_site(SiteMode.IT_PARK, seed=42)
    # Trigger sudden arrivals to reach ~95 EVs x 96 intervals
    sim.trigger_scenario("sudden_arrivals")  # type: ignore[arg-type]
    assert sim.active_schedule is not None
    assert sim.active_schedule.validation.approved is True
    assert sim.active_schedule.explanation.solve_time_ms < 2000.0
    assert isinstance(SiteSettings(), SiteSettings)
