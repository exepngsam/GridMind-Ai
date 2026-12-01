import { useEffect, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@/api/client';
import { StateNotice } from '@/components/EmptyErrorState';
import { MetricCard } from '@/components/MetricCard';
import { StatusBadge } from '@/components/StatusBadge';
import { formatKw } from '@/lib/format';
import { MotionPage } from '@/motion/MotionPage';
import { ForecastResponse, useGridStore } from '@/store/useGridStore';

export function ForecastPage() {
  const overview = useGridStore((s) => s.overview);
  const reducedMotion = useGridStore((s) => s.reducedMotion);
  const [horizon, setHorizon] = useState(96);
  const [fallback, setFallback] = useState<string>('');
  const [data, setData] = useState<ForecastResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    void api
      .getForecast(horizon, fallback || undefined)
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [horizon, fallback, overview?.mode]);

  if (loading && !data) {
    return <StateNotice kind="loading" title="Loading demand forecast..." />;
  }
  if (!data) {
    return <StateNotice kind="error" title="Forecast unavailable" />;
  }

  const peakPoint = data.points.reduce((a, b) =>
    b.predicted_total_kw > a.predicted_total_kw ? b : a
  );
  const minHeadroom = Math.min(...data.points.map((p) => p.safe_import_kw - p.predicted_total_kw));

  const chartData = data.points.map((p) => ({
    time: p.timestamp_label,
    predicted: p.predicted_total_kw,
    band: [p.p10_total_kw, p.p90_total_kw],
    p90: p.p90_total_kw,
    p10: p.p10_total_kw,
    actual: p.actual_total_kw,
  }));

  return (
    <MotionPage className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-xl font-semibold text-text-0">
              24h Demand & EV Arrival Forecast
            </h1>
            <StatusBadge
              tone={data.model_type === 'xgboost_ml' ? 'ok' : 'warn'}
              label={data.model_type.replaceAll('_', ' ')}
            />
          </div>
          <p className="mt-1 text-xs text-text-1">{data.training_label}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Forecast horizon"
            value={horizon}
            onChange={(e) => setHorizon(Number(e.target.value))}
            className="rounded-sm border border-line bg-bg-1 px-2.5 py-2 font-mono text-text-0"
          >
            <option value={24}>6 Hours</option>
            <option value={48}>12 Hours</option>
            <option value={96}>24 Hours</option>
          </select>
          <select
            aria-label="Forecast model mode"
            value={fallback}
            onChange={(e) => setFallback(e.target.value)}
            className="rounded-sm border border-line bg-bg-1 px-2.5 py-2 font-mono text-text-0"
          >
            <option value="">XGBoost ML (Primary)</option>
            <option value="seasonal_naive">Seasonal-Naive Fallback</option>
            <option value="conservative_p90">Conservative P90 Fallback</option>
          </select>
        </div>
      </div>

      {data.fallback_reason && <StatusBadge tone="warn" label={data.fallback_reason} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricCard
          label="Holdout MAE (ML vs Naive)"
          value={`${data.mae_kw} kW`}
          subValue={`Baseline: ${data.baseline_mae_kw} kW`}
          tone="accent"
        />
        <MetricCard
          label="Holdout MAPE"
          value={`${data.mape_pct}%`}
          subValue={`Baseline: ${data.baseline_mape_pct}%`}
          tone="ok"
        />
        <MetricCard
          label="Predicted Uncoord Peak"
          value={formatKw(peakPoint.predicted_total_kw)}
          subValue={`At ${peakPoint.timestamp_label} (P90 ${formatKw(peakPoint.p90_total_kw)})`}
          tone={peakPoint.predicted_total_kw > peakPoint.safe_import_kw ? 'warn' : 'default'}
        />
        <MetricCard
          label="Min Capacity Headroom"
          value={formatKw(minHeadroom)}
          subValue={minHeadroom < 0 ? 'Peak shaving required' : 'Within safe ceiling'}
          tone={minHeadroom < 0 ? 'crit' : 'ok'}
        />
      </div>

      <section className="panel-surface p-4 space-y-3">
        <h2 className="font-display text-sm font-semibold text-text-0">
          Predicted Site Load + P10–P90 Uncertainty Band vs. Actual
        </h2>
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#1f2b3e" strokeDasharray="3 3" />
              <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} interval={8} />
              <YAxis stroke="#64748b" tick={{ fontSize: 11 }} unit=" kW" />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0e1522',
                  borderColor: '#2e3e57',
                  fontSize: '12px',
                  fontFamily: 'JetBrains Mono',
                }}
              />
              <Area
                type="monotone"
                dataKey="p90"
                stroke="none"
                fill="#22d3ee"
                fillOpacity={0.14}
                name="P90 Upper kW"
                isAnimationActive={!reducedMotion}
                animationDuration={420}
              />
              <Area
                type="monotone"
                dataKey="p10"
                stroke="none"
                fill="#070b12"
                fillOpacity={0.7}
                name="P10 Lower kW"
                isAnimationActive={!reducedMotion}
                animationDuration={420}
              />
              <Line
                type="monotone"
                dataKey="predicted"
                stroke="#22d3ee"
                strokeWidth={2}
                dot={false}
                name="Predicted Total kW"
                isAnimationActive={!reducedMotion}
                animationDuration={480}
              />
              <Line
                type="monotone"
                dataKey="actual"
                stroke="#10b981"
                strokeWidth={2}
                dot={false}
                connectNulls={false}
                name="Actual Total kW"
                isAnimationActive={!reducedMotion}
                animationDuration={420}
              />
              <ReferenceLine
                y={data.points[0]?.safe_import_kw ?? 380}
                stroke="#ef4444"
                strokeDasharray="5 5"
                label={{ value: 'Safe Limit', fill: '#ef4444', fontSize: 11 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>
    </MotionPage>
  );
}
