import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api } from '@/api/client';
import { ComparisonPanel } from '@/components/ComparisonPanel';
import { StateNotice } from '@/components/EmptyErrorState';
import { formatCurrency, formatKw, formatPct } from '@/lib/format';
import { MotionPage } from '@/motion/MotionPage';
import { useGridStore } from '@/store/useGridStore';

export function AnalyticsPage() {
  const overview = useGridStore((s) => s.overview);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    void api.getAnalyticsCompare().then((res) => setHistory(res.history));
  }, [overview?.active_scenario, overview?.mode]);

  if (!overview) {
    return <StateNotice kind="loading" title="Loading Analytics & Reports..." />;
  }

  return (
    <MotionPage className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-text-0">
            Analytics & Run History
          </h1>
          <p className="text-xs text-text-1">
            Peak demand trends, cost savings, fairness index, and estimated carbon accounting.
          </p>
        </div>
        <a
          href="/api/v1/analytics/export.csv"
          download="gridmind_schedule_report.csv"
          className="inline-flex items-center gap-1.5 rounded-sm bg-accent px-4 py-2 font-display text-xs font-semibold text-bg-0 hover:brightness-110 min-h-[44px]"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Export CSV
        </a>
      </div>

      <ComparisonPanel comparison={overview.comparison} />

      <section className="panel-surface p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-text-0">
            Recent Optimization Runs ({history.length})
          </h2>
          <span className="font-mono text-[11px] text-text-2">
            Carbon figures are estimates ({overview.comparison.emission_factor_source})
          </span>
        </div>

        <div className="scroll-region max-h-80">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="border-b border-line font-mono text-[11px] uppercase text-text-2">
              <tr>
                <th className="py-2 pr-3">Scenario</th>
                <th className="py-2 px-2">Mode</th>
                <th className="py-2 px-2">Opt Peak</th>
                <th className="py-2 px-2">Peak Cut</th>
                <th className="py-2 px-2">Cost Savings</th>
                <th className="py-2 px-2">Delivered</th>
                <th className="py-2 pl-2">Fairness</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {history.map((r, i) => (
                <tr key={String(r.id ?? i)}>
                  <th scope="row" className="py-2 pr-3 font-mono text-text-0">
                    {String(r.scenario)}
                  </th>
                  <td className="py-2 px-2 mono-data text-text-1">{String(r.mode)}</td>
                  <td className="py-2 px-2 mono-data text-accent">
                    {formatKw(Number(r.optimized_peak_kw ?? 0))}
                  </td>
                  <td className="py-2 px-2 mono-data text-ok">
                    {formatPct(Number(r.peak_reduction_pct ?? 0))}
                  </td>
                  <td className="py-2 px-2 mono-data text-ok">
                    {formatCurrency(Number(r.cost_savings ?? 0), overview.currency)}
                  </td>
                  <td className="py-2 px-2 mono-data text-text-0">
                    {formatPct(Number(r.delivered_pct ?? 0))}
                  </td>
                  <td className="py-2 pl-2 mono-data text-text-0">
                    {Number(r.fairness ?? 1).toFixed(3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </MotionPage>
  );
}
