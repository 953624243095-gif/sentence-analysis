import { useEffect, useState } from 'react';
import type { AnalyticsSummary } from '../../../shared/types';
import { apiFetch } from '../../lib/api';
import { formatPct, formatShortDate, moodChartColor } from '../../lib/styles';
import { ChartCanvas } from '../../components/ChartCanvas';

export function AnalyticsView({ refreshTick }: { refreshTick: number }) {
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    apiFetch<AnalyticsSummary>('/api/v1/analytics')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load analytics.'))
      .finally(() => setLoading(false));
  }, [refreshTick]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {[1, 2, 3, 4].map((k) => (
          <div key={k} className="h-72 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
        ))}
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-8 text-sm text-red-700 dark:text-red-400">
        {error || 'Unable to load analytics.'}
      </div>
    );
  }

  if (data.totalAnalyses === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          Analytics
        </h1>
        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-12 text-center">
          <h2 className="text-lg font-display font-semibold">No records to aggregate yet</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
            Run a few sentence analyses first. Every chart here computes live distributions from your stored records.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          Analytics
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Computed live from {data.totalAnalyses} stored record{data.totalAnalyses === 1 ? '' : 's'} · Average mood confidence {formatPct(data.avgMoodConfidence)}.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6">
          <h2 className="text-sm font-display font-semibold mb-4">Mood Breakdown</h2>
          <ChartCanvas
            type="bar"
            height={240}
            ariaLabel="Mood breakdown bar chart"
            data={{
              labels: data.moodDistribution.map((m) => m.label),
              datasets: [
                {
                  label: 'Sentences',
                  data: data.moodDistribution.map((m) => m.count),
                  backgroundColor: data.moodDistribution.map((m) => moodChartColor(m.label)),
                  borderRadius: 6,
                },
              ],
            }}
            options={{ plugins: { legend: { display: false } } }}
          />
        </div>

        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6">
          <h2 className="text-sm font-display font-semibold mb-4">Sentiment Distribution</h2>
          <ChartCanvas
            type="doughnut"
            height={240}
            ariaLabel="Sentiment distribution chart"
            data={{
              labels: data.sentimentDistribution.map((s) => s.label),
              datasets: [
                {
                  data: data.sentimentDistribution.map((s) => s.count),
                  backgroundColor: data.sentimentDistribution.map((s) =>
                    s.label === 'Positive'
                      ? '#15803D'
                      : s.label === 'Negative'
                        ? '#B91C1C'
                        : '#64748B'
                  ),
                  borderWidth: 0,
                },
              ],
            }}
            options={{ plugins: { legend: { position: 'bottom' } } }}
          />
        </div>

        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6">
          <h2 className="text-sm font-display font-semibold mb-4">Intent Frequency</h2>
          <ChartCanvas
            type="bar"
            height={240}
            ariaLabel="Intent frequency chart"
            data={{
              labels: data.intentDistribution.map((i) => i.label),
              datasets: [
                {
                  label: 'Count',
                  data: data.intentDistribution.map((i) => i.count),
                  backgroundColor: '#D4AF37',
                  borderRadius: 6,
                },
              ],
            }}
            options={{ plugins: { legend: { display: false } } }}
          />
        </div>

        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6">
          <h2 className="text-sm font-display font-semibold mb-4">Mood Confidence Histogram</h2>
          <ChartCanvas
            type="bar"
            height={240}
            ariaLabel="Confidence histogram"
            data={{
              labels: data.confidenceHistogram.map((b) => b.bucket),
              datasets: [
                {
                  label: 'Records',
                  data: data.confidenceHistogram.map((b) => b.count),
                  backgroundColor: '#334155',
                  borderRadius: 6,
                },
              ],
            }}
            options={{ plugins: { legend: { display: false } } }}
          />
        </div>
      </div>

      {/* Activity timeline & Mode breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6">
          <h2 className="text-sm font-display font-semibold mb-4">14-Day Volume</h2>
          <ChartCanvas
            type="line"
            height={220}
            ariaLabel="14-day analysis volume"
            data={{
              labels: data.activityTimeline.map((d) => formatShortDate(d.date)),
              datasets: [
                {
                  label: 'Analyses',
                  data: data.activityTimeline.map((d) => d.count),
                  borderColor: '#D4AF37',
                  backgroundColor: 'rgba(212, 175, 55, 0.12)',
                  fill: true,
                  tension: 0.3,
                },
              ],
            }}
            options={{ plugins: { legend: { display: false } } }}
          />
        </div>

        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6">
          <h2 className="text-sm font-display font-semibold mb-4">Analysis Mode Split</h2>
          <div className="space-y-4 mt-4">
            {data.modeBreakdown.map((m) => {
              const pct = data.totalAnalyses ? (m.count / data.totalAnalyses) * 100 : 0;
              return (
                <div key={m.mode} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {m.mode === 'ml' ? 'Classical ML' : 'Deep Contextual'}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {m.count} ({pct.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: m.mode === 'ml' ? '#D4AF37' : '#15803D',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Top keywords table */}
      {data.topKeywords.length > 0 && (
        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6">
          <h2 className="text-sm font-display font-semibold mb-4">Most Frequent Weighted Terms</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E6DEC8] dark:border-[#2A251B] text-xs text-slate-500 dark:text-slate-400">
                  <th className="text-left font-medium pb-2.5">Term</th>
                  <th className="text-right font-medium pb-2.5">Occurrences</th>
                  <th className="text-right font-medium pb-2.5">Mean TF-IDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {data.topKeywords.map((kw) => (
                  <tr key={kw.term}>
                    <td className="py-2 font-medium text-slate-800 dark:text-slate-200">{kw.term}</td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {kw.count}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {kw.avgScore.toFixed(3)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
