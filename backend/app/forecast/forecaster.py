"""Forecasting pipeline: 90-day synthetic history + XGBoost + P10/P90 + Seasonal-Naive fallback."""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from xgboost import XGBRegressor

from app.schemas.domain import (
    ForecastPoint,
    ForecastResponse,
    SiteMode,
    SiteSettings,
)


@dataclass
class TrainedForecaster:
    mode: SiteMode
    building_model: XGBRegressor
    ev_model: XGBRegressor
    building_residual_p10: float
    building_residual_p90: float
    ev_residual_p10: float
    ev_residual_p90: float
    mae_kw: float
    mape_pct: float
    baseline_mae_kw: float
    baseline_mape_pct: float
    seasonal_building_mean: list[float]
    seasonal_ev_mean: list[float]
    p90_building_profile: list[float]
    p90_ev_profile: list[float]


def _synthetic_day_curves(mode: SiteMode, day_idx: int, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray]:
    """Generate one 96-interval day of synthetic building and EV baseline demand."""
    t = np.arange(96, dtype=float)
    is_weekend = (day_idx % 7) in (5, 6)
    temp_wave = 1.0 + 0.08 * math.sin(2 * math.pi * day_idx / 30.0)

    if mode == SiteMode.RESIDENTIAL:
        # Morning & evening residential peak
        b_base = 75.0 + 55.0 * np.exp(-0.5 * ((t - 32) / 6.0) ** 2) + 120.0 * np.exp(-0.5 * ((t - 78) / 7.5) ** 2)
        if is_weekend:
            b_base *= 1.08
        ev_base = 15.0 + 110.0 * np.exp(-0.5 * ((t - 80) / 8.0) ** 2) + 65.0 * np.exp(-0.5 * ((t - 10) / 8.0) ** 2)
    else:
        # IT Park daytime commercial occupancy + HVAC + workplace EV arrival wave
        b_base = 180.0 + 460.0 * np.exp(-0.5 * ((t - 52) / 14.0) ** 2) + 60.0 * np.exp(-0.5 * ((t - 40) / 6.0) ** 2)
        if is_weekend:
            b_base *= 0.42
        ev_base = 20.0 + 340.0 * np.exp(-0.5 * ((t - 44) / 9.0) ** 2) + 90.0 * np.exp(-0.5 * ((t - 62) / 7.0) ** 2)
        if is_weekend:
            ev_base *= 0.25

    b_noise = rng.normal(0.0, b_base * 0.045)
    ev_noise = rng.normal(0.0, np.maximum(5.0, ev_base * 0.07))
    return (
        np.clip(b_base * temp_wave + b_noise, 15.0, None),
        np.clip(ev_base * temp_wave + ev_noise, 0.0, None),
    )


def _features_for_step(day_idx: int, interval_idx: int, prev_b: float, prev_ev: float) -> list[float]:
    angle = 2.0 * math.pi * (interval_idx / 96.0)
    dow = day_idx % 7
    is_weekend = 1.0 if dow in (5, 6) else 0.0
    return [
        float(interval_idx),
        math.sin(angle),
        math.cos(angle),
        math.sin(2 * angle),
        math.cos(2 * angle),
        float(dow),
        is_weekend,
        float(prev_b),
        float(prev_ev),
    ]


class ForecastService:
    """Manages 90-day synthetic training, XGBoost inference, and safe fallbacks."""

    def __init__(self) -> None:
        self._models: dict[SiteMode, TrainedForecaster] = {}

    def train_for_mode(self, mode: SiteMode, seed: int = 42) -> TrainedForecaster:
        rng = np.random.default_rng(seed + (0 if mode == SiteMode.RESIDENTIAL else 1000))
        days = 90
        b_hist = np.zeros((days, 96))
        ev_hist = np.zeros((days, 96))

        for d in range(days):
            b_hist[d], ev_hist[d] = _synthetic_day_curves(mode, d, rng)

        X_rows: list[list[float]] = []
        y_b: list[float] = []
        y_ev: list[float] = []
        for d in range(1, days):
            for t in range(96):
                prev_t = (t - 1) % 96
                prev_d = d if t > 0 else d - 1
                X_rows.append(_features_for_step(d, t, b_hist[prev_d, prev_t], ev_hist[prev_d, prev_t]))
                y_b.append(float(b_hist[d, t]))
                y_ev.append(float(ev_hist[d, t]))

        X = np.array(X_rows, dtype=np.float32)
        yb = np.array(y_b, dtype=np.float32)
        yev = np.array(y_ev, dtype=np.float32)

        split = (75) * 96  # Last 14 days holdout
        X_tr, X_te = X[:split], X[split:]
        yb_tr, yb_te = yb[:split], yb[split:]
        yev_tr, yev_te = yev[:split], yev[split:]

        b_model = XGBRegressor(n_estimators=70, max_depth=4, learning_rate=0.08, random_state=seed, n_jobs=2)
        ev_model = XGBRegressor(n_estimators=70, max_depth=4, learning_rate=0.08, random_state=seed, n_jobs=2)
        b_model.fit(X_tr, yb_tr)
        ev_model.fit(X_tr, yev_tr)

        pb_te = np.clip(b_model.predict(X_te), 0.0, None)
        pev_te = np.clip(ev_model.predict(X_te), 0.0, None)
        tot_actual = yb_te + yev_te
        tot_pred = pb_te + pev_te

        mae_kw = float(np.mean(np.abs(tot_actual - tot_pred)))
        mape_pct = float(np.mean(np.abs(tot_actual - tot_pred) / np.maximum(1.0, tot_actual)) * 100.0)

        # Seasonal-naive baseline (7 days prior)
        b_naive = b_hist[76 - 7 : days - 7].reshape(-1)
        ev_naive = ev_hist[76 - 7 : days - 7].reshape(-1)
        tot_naive = b_naive + ev_naive
        base_mae = float(np.mean(np.abs(tot_actual - tot_naive)))
        base_mape = float(np.mean(np.abs(tot_actual - tot_naive) / np.maximum(1.0, tot_actual)) * 100.0)

        res_b = yb_te - pb_te
        res_ev = yev_te - pev_te

        trained = TrainedForecaster(
            mode=mode,
            building_model=b_model,
            ev_model=ev_model,
            building_residual_p10=float(np.percentile(res_b, 10)),
            building_residual_p90=float(np.percentile(res_b, 90)),
            ev_residual_p10=float(np.percentile(res_ev, 10)),
            ev_residual_p90=float(np.percentile(res_ev, 90)),
            mae_kw=round(mae_kw, 2),
            mape_pct=round(mape_pct, 2),
            baseline_mae_kw=round(base_mae, 2),
            baseline_mape_pct=round(base_mape, 2),
            seasonal_building_mean=[round(float(x), 2) for x in np.mean(b_hist, axis=0)],
            seasonal_ev_mean=[round(float(x), 2) for x in np.mean(ev_hist, axis=0)],
            p90_building_profile=[round(float(x), 2) for x in np.percentile(b_hist, 90, axis=0)],
            p90_ev_profile=[round(float(x), 2) for x in np.percentile(ev_hist, 90, axis=0)],
        )
        self._models[mode] = trained
        return trained

    def get_model(self, mode: SiteMode, seed: int = 42) -> TrainedForecaster:
        if mode not in self._models:
            return self.train_for_mode(mode, seed=seed)
        return self._models[mode]

    def predict(
        self,
        settings: SiteSettings,
        horizon_intervals: int,
        actual_building_so_far: list[float],
        actual_ev_so_far: list[float],
        current_interval: int,
        force_fallback: str | None = None,
    ) -> ForecastResponse:
        model = self.get_model(settings.mode, seed=settings.seed)
        safe_kw = settings.safe_import_kw
        points: list[ForecastPoint] = []

        if force_fallback == "conservative_p90":
            for t in range(horizon_intervals):
                idx = t % 96
                pb = model.p90_building_profile[idx]
                pev = model.p90_ev_profile[idx]
                tot = pb + pev
                hh, mm = (idx * 15) // 60, (idx * 15) % 60
                act = (
                    round(actual_building_so_far[idx] + actual_ev_so_far[idx], 2)
                    if idx <= current_interval and idx < len(actual_building_so_far)
                    else None
                )
                points.append(
                    ForecastPoint(
                        interval_idx=idx,
                        timestamp_label=f"{hh:02d}:{mm:02d}",
                        predicted_building_kw=round(pb, 2),
                        p10_building_kw=round(pb * 0.85, 2),
                        p90_building_kw=round(pb * 1.10, 2),
                        predicted_ev_kw=round(pev, 2),
                        predicted_total_kw=round(tot, 2),
                        p10_total_kw=round(tot * 0.85, 2),
                        p90_total_kw=round(tot * 1.12, 2),
                        actual_total_kw=act,
                        safe_import_kw=safe_kw,
                        is_peak_window=(17 <= hh < 22),
                    )
                )
            return ForecastResponse(
                site_id=settings.site_id,
                horizon_intervals=horizon_intervals,
                model_type="conservative_p90_fallback",
                mae_kw=model.baseline_mae_kw,
                mape_pct=model.baseline_mape_pct,
                baseline_mae_kw=model.baseline_mae_kw,
                baseline_mape_pct=model.baseline_mape_pct,
                fallback_reason="Primary and baseline models unavailable; using historical P90 load",
                points=points,
            )

        if force_fallback == "seasonal_naive":
            for t in range(horizon_intervals):
                idx = t % 96
                pb = model.seasonal_building_mean[idx]
                pev = model.seasonal_ev_mean[idx]
                tot = pb + pev
                hh, mm = (idx * 15) // 60, (idx * 15) % 60
                act = (
                    round(actual_building_so_far[idx] + actual_ev_so_far[idx], 2)
                    if idx <= current_interval and idx < len(actual_building_so_far)
                    else None
                )
                points.append(
                    ForecastPoint(
                        interval_idx=idx,
                        timestamp_label=f"{hh:02d}:{mm:02d}",
                        predicted_building_kw=round(pb, 2),
                        p10_building_kw=round(max(0.0, pb * 0.88), 2),
                        p90_building_kw=round(pb * 1.12, 2),
                        predicted_ev_kw=round(pev, 2),
                        predicted_total_kw=round(tot, 2),
                        p10_total_kw=round(max(0.0, tot * 0.88), 2),
                        p90_total_kw=round(tot * 1.14, 2),
                        actual_total_kw=act,
                        safe_import_kw=safe_kw,
                        is_peak_window=(17 <= hh < 22),
                    )
                )
            return ForecastResponse(
                site_id=settings.site_id,
                horizon_intervals=horizon_intervals,
                model_type="seasonal_naive_baseline",
                mae_kw=model.baseline_mae_kw,
                mape_pct=model.baseline_mape_pct,
                baseline_mae_kw=model.baseline_mae_kw,
                baseline_mape_pct=model.baseline_mape_pct,
                fallback_reason="ML forecaster bypassed; using seasonal-naive baseline",
                points=points,
            )

        # ML XGBoost prediction
        prev_b = model.seasonal_building_mean[0]
        prev_ev = model.seasonal_ev_mean[0]
        X_batch = []
        for t in range(horizon_intervals):
            idx = t % 96
            X_batch.append(_features_for_step(90, idx, prev_b, prev_ev))
            prev_b = model.seasonal_building_mean[idx]
            prev_ev = model.seasonal_ev_mean[idx]

        X_arr = np.array(X_batch, dtype=np.float32)
        pb_arr = np.clip(model.building_model.predict(X_arr), 10.0, None)
        pev_arr = np.clip(model.ev_model.predict(X_arr), 0.0, None)

        for t in range(horizon_intervals):
            idx = t % 96
            pb = float(pb_arr[t])
            pev = float(pev_arr[t])
            tot = pb + pev
            p10_b = max(5.0, pb + model.building_residual_p10)
            p90_b = max(pb, pb + model.building_residual_p90)
            p10_tot = max(5.0, tot + model.building_residual_p10 + model.ev_residual_p10)
            p90_tot = max(tot, tot + model.building_residual_p90 + model.ev_residual_p90)
            hh, mm = (idx * 15) // 60, (idx * 15) % 60
            act = (
                round(actual_building_so_far[idx] + actual_ev_so_far[idx], 2)
                if idx <= current_interval and idx < len(actual_building_so_far)
                else None
            )
            points.append(
                ForecastPoint(
                    interval_idx=idx,
                    timestamp_label=f"{hh:02d}:{mm:02d}",
                    predicted_building_kw=round(pb, 2),
                    p10_building_kw=round(p10_b, 2),
                    p90_building_kw=round(p90_b, 2),
                    predicted_ev_kw=round(pev, 2),
                    predicted_total_kw=round(tot, 2),
                    p10_total_kw=round(p10_tot, 2),
                    p90_total_kw=round(p90_tot, 2),
                    actual_total_kw=act,
                    safe_import_kw=safe_kw,
                    is_peak_window=(17 <= hh < 22),
                )
            )

        return ForecastResponse(
            site_id=settings.site_id,
            horizon_intervals=horizon_intervals,
            model_type="xgboost_ml",
            mae_kw=model.mae_kw,
            mape_pct=model.mape_pct,
            baseline_mae_kw=model.baseline_mae_kw,
            baseline_mape_pct=model.baseline_mape_pct,
            fallback_reason=None,
            points=points,
        )
