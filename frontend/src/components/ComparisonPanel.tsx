import { ComparisonMetrics } from '@/store/useGridStore';
import { formatCarbonKg, formatCurrency, formatKw, formatPct } from '@/lib/format';

interface ComparisonPanelProps {
  comparison: ComparisonMetrics;
  title?: string;
}

export function ComparisonPanel({
  comparison,
  title = 'Baseline vs. GRIDMIND Optimized',
}: ComparisonPanelProps) {
  const rows = [
    {
      metric: 'Peak Grid Demand',
      baseline: formatKw(comparison.baseline_peak_kw),
      optimized: formatKw(comparison.optimized_peak_kw),
      delta: `-${formatKw(comparison.peak_reduction_kw)} (${formatPct(comparison.peak_reduction_pct)})`,
      good: comparison.peak_reduction_kw >= 0,
    },
    {
      metric: 'Energy Cost (24h)',
      baseline: formatCurrency(comparison.baseline_cost, comparison.currency),
      optimized: formatCurrency(comparison.optimized_cost, comparison.currency),
      delta: `${comparison.cost_savings >= 0 ? '-' : '+'}${formatCurrency(Math.abs(comparison.cost_savings), comparison.currency)} (${formatPct(comparison.cost_savings_pct)})`,
      good: comparison.cost_savings >= 0,
    },
    {
      metric: 'Energy Delivered',
      baseline: formatPct(comparison.baseline_delivered_pct),
      optimized: formatPct(comparison.optimized_delivered_pct),
      delta: `${(comparison.optimized_delivered_pct - comparison.baseline_delivered_pct).toFixed(1)} pp`,
      good: comparison.optimized_delivered_pct >= comparison.baseline_delivered_pct - 0.1,
    },
    {
      metric: "Jain's Fairness Index",
      baseline: comparison.baseline_fairness.toFixed(3),
      optimized: comparison.optimized_fairness.toFixed(3),
      delta: `${comparison.optimized_fairness - comparison.baseline_fairness >= 0 ? '+' : ''}${(comparison.optimized_fairness - comparison.baseline_fairness).toFixed(3)}`,
      good: comparison.optimized_fairness >= comparison.baseline_fairness,
    },
    {
      metric: 'Transformer Overloads',
      baseline: `${comparison.baseline_overloads} intervals`,
      optimized: `${comparison.optimized_overloads} intervals`,
      delta: comparison.optimized_overloads === 0 ? 'ZERO BREACHES' : 'BREACH',
      good: comparison.optimized_overloads === 0,
    },
    {
      metric: 'Carbon Estimate',
      baseline: formatCarbonKg(comparison.estimated_carbon_kg_baseline),
      optimized: formatCarbonKg(comparison.estimated_carbon_kg_optimized),
      delta: `${(comparison.estimated_carbon_kg_baseline - comparison.estimated_carbon_kg_optimized).toFixed(1)} kg saved`,
      good: comparison.estimated_carbon_kg_optimized <= comparison.estimated_carbon_kg_baseline,
    },
  ];

  return (
    <section className="panel-surface p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
        <h2 className="font-display text-sm font-semibold text-text-0">{title}</h2>
        <span className="font-mono text-[11px] text-text-2">
          {comparison.emission_factor_source}
        </span>
      </div>
      <div className="scroll-region">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-line font-mono text-[11px] uppercase text-text-2">
              <th className="py-2 pr-3">Metric</th>
              <th className="py-2 px-3">Uncoordinated Baseline</th>
              <th className="py-2 px-3">GRIDMIND Optimized</th>
              <th className="py-2 pl-3 text-right">Impact</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.metric}>
                <th scope="row" className="py-2.5 pr-3 font-medium text-text-0">
                  {r.metric}
                </th>
                <td className="py-2.5 px-3 mono-data text-text-1">{r.baseline}</td>
                <td className="py-2.5 px-3 mono-data text-text-0 font-medium">{r.optimized}</td>
                <td
                  className={`py-2.5 pl-3 mono-data text-right font-medium ${
                    r.good ? 'text-ok' : 'text-warn'
                  }`}
                >
                  {r.delta}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
