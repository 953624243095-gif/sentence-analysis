import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Box,
  Columns2,
  FileSpreadsheet,
  Mic,
  PlusSquare,
  ScanFace,
  Volume2,
  Wand2,
} from 'lucide-react';
import type { AnalysisRecord, AnalyticsSummary, PaginatedResponse } from '../../../shared/types';
import { apiFetch } from '../../lib/api';
import {
  formatDateTime,
  formatPct,
  formatShortDate,
  intentEmoji,
  moodChartColor,
  moodEmoji,
  moodTextClass,
  sentimentEmoji,
  sentimentTextClass,
} from '../../lib/styles';
import { ChartCanvas } from '../../components/ChartCanvas';
import { TiltCard } from '../../components/TiltCard';
import type { WorkspaceSection } from '../../components/AppShell';

interface OverviewViewProps {
  onNavigate: (section: WorkspaceSection) => void;
  onInspectRecord: (record: AnalysisRecord) => void;
  refreshTick: number;
}

export function OverviewView({ onNavigate, onInspectRecord, refreshTick }: OverviewViewProps) {
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [recent, setRecent] = useState<AnalysisRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      apiFetch<AnalyticsSummary>('/api/v1/analytics'),
      apiFetch<PaginatedResponse<AnalysisRecord>>('/api/v1/history?page=1&pageSize=6'),
    ])
      .then(([a, h]) => {
        if (!active) return;
        setAnalytics(a);
        setRecent(h.items);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((k) => (
            <div key={k} className="h-24 rounded-2xl bg-[#EFE9DA] dark:bg-[#191712] animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-72 rounded-2xl bg-[#EFE9DA] dark:bg-[#191712] animate-pulse" />
          <div className="h-72 rounded-2xl bg-[#EFE9DA] dark:bg-[#191712] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !analytics) {
    return (
      <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-8 text-sm text-rose-700 dark:text-rose-400">
        {error || 'Dashboard data could not be loaded.'}
      </div>
    );
  }

  const isEmpty = analytics.totalAnalyses === 0;

  return (
    <div className="space-y-6">
      {/* Header row + quick actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#171512] dark:text-[#F5F1E6]">
            Overview
          </h1>
          <p className="text-sm text-[#5A5243] dark:text-[#B8AE96] mt-1">
            All metrics are aggregated directly from your saved text, voice, and face analyses.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('analyze')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl gold-btn whitespace-nowrap"
          >
            <PlusSquare className="w-3.5 h-3.5" />
            New Analysis
          </button>
          <button
            type="button"
            onClick={() => onNavigate('galaxy')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#171512] dark:text-[#F4DC8B] border gold-border bg-white dark:bg-[#11100D] hover:bg-[#D4AF37]/10 rounded-xl transition-colors whitespace-nowrap"
          >
            <Box className="w-3.5 h-3.5 text-[#B8860B] dark:text-[#E5C158]" />
            3D Map
          </button>
          <button
            type="button"
            onClick={() => onNavigate('rewrite')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#171512] dark:text-[#F4DC8B] border gold-border bg-white dark:bg-[#11100D] hover:bg-[#D4AF37]/10 rounded-xl transition-colors whitespace-nowrap"
          >
            <Wand2 className="w-3.5 h-3.5 text-[#B8860B] dark:text-[#E5C158]" />
            Tone
          </button>
          <button
            type="button"
            onClick={() => onNavigate('lab')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#171512] dark:text-[#F4DC8B] border gold-border bg-white dark:bg-[#11100D] hover:bg-[#D4AF37]/10 rounded-xl transition-colors whitespace-nowrap"
          >
            <Volume2 className="w-3.5 h-3.5 text-[#B8860B] dark:text-[#E5C158]" />
            Lab
          </button>
          <button
            type="button"
            onClick={() => onNavigate('face')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#171512] dark:text-[#F4DC8B] border gold-border bg-white dark:bg-[#11100D] hover:bg-[#D4AF37]/10 rounded-xl transition-colors whitespace-nowrap"
          >
            <ScanFace className="w-3.5 h-3.5 text-[#B8860B] dark:text-[#E5C158]" />
            Face Emotion
          </button>
          <button
            type="button"
            onClick={() => onNavigate('voice')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#171512] dark:text-[#F4DC8B] border gold-border bg-white dark:bg-[#11100D] hover:bg-[#D4AF37]/10 rounded-xl transition-colors whitespace-nowrap"
          >
            <Mic className="w-3.5 h-3.5 text-[#B8860B] dark:text-[#E5C158]" />
            Voice Studio
          </button>
          <button
            type="button"
            onClick={() => onNavigate('bulk')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#5A5243] dark:text-[#D5C9A8] border border-[#E6DEC8] dark:border-[#2C271E] bg-white dark:bg-[#11100D] hover:border-[#D4AF37]/50 rounded-xl transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Bulk
          </button>
          <button
            type="button"
            onClick={() => onNavigate('compare')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#5A5243] dark:text-[#D5C9A8] border border-[#E6DEC8] dark:border-[#2C271E] bg-white dark:bg-[#11100D] hover:border-[#D4AF37]/50 rounded-xl transition-colors whitespace-nowrap"
          >
            <Columns2 className="w-3.5 h-3.5" />
            Compare
          </button>
        </div>
      </div>

      {/* KPI Strip with subtle 3D Tilt */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <TiltCard className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 gold-surface">
          <div className="text-xs text-[#7A705D] dark:text-[#A89E88]">Total Analyses</div>
          <div className="text-2xl font-display font-bold tabular-nums gold-text mt-1.5">
            {analytics.totalAnalyses}
          </div>
          <div className="text-xs text-[#7A705D] dark:text-[#9C927C] mt-1">Saved to your account</div>
        </TiltCard>
        <TiltCard className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 gold-surface">
          <div className="text-xs text-[#7A705D] dark:text-[#A89E88]">Dominant Mood</div>
          <div className={`text-2xl font-display font-bold mt-1.5 flex items-center gap-2 ${analytics.dominantMood ? moodTextClass(analytics.dominantMood) : 'text-[#8E846E]'}`}>
            {analytics.dominantMood ? (
              <>
                <span aria-hidden="true">{moodEmoji(analytics.dominantMood)}</span>
                <span>{analytics.dominantMood}</span>
              </>
            ) : (
              '—'
            )}
          </div>
          <div className="text-xs text-[#7A705D] dark:text-[#9C927C] mt-1">
            {analytics.dominantSentiment ? `${analytics.dominantSentiment} sentiment` : 'No data yet'}
          </div>
        </TiltCard>
        <TiltCard className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 gold-surface">
          <div className="text-xs text-[#7A705D] dark:text-[#A89E88]">Avg Confidence</div>
          <div className="text-2xl font-display font-bold font-mono tabular-nums text-[#171512] dark:text-[#F5F1E6] mt-1.5">
            {isEmpty ? '—' : formatPct(analytics.avgMoodConfidence)}
          </div>
          <div className="text-xs text-[#7A705D] dark:text-[#9C927C] mt-1">Mood softmax mean</div>
        </TiltCard>
        <TiltCard className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 gold-surface">
          <div className="text-xs text-[#7A705D] dark:text-[#A89E88]">Saved Favorites</div>
          <div className="text-2xl font-display font-bold tabular-nums text-[#171512] dark:text-[#F5F1E6] mt-1.5">
            {analytics.favoritesCount}
          </div>
          <div className="text-xs text-[#7A705D] dark:text-[#9C927C] mt-1">
            {analytics.sharedCount} shared link{analytics.sharedCount === 1 ? '' : 's'}
          </div>
        </TiltCard>
      </div>

      {/* Empty State */}
      {isEmpty ? (
        <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-10 lg:p-14 text-center space-y-4 gold-surface">
          <div className="text-3xl">✨ 🎭 🎙️</div>
          <h2 className="text-xl font-display font-semibold text-[#171512] dark:text-[#F5F1E6]">
            Your intelligence workspace is ready
          </h2>
          <p className="text-sm text-[#5A5243] dark:text-[#B8AE96] max-w-md mx-auto leading-relaxed">
            No fake metrics are displayed here. Analyze a sentence, scan a facial expression, or speak into Voice Studio to populate live charts.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('analyze')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm rounded-xl gold-btn"
            >
              Analyze first sentence
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('face')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#171512] dark:text-[#F4DC8B] border gold-border rounded-xl hover:bg-[#D4AF37]/10 transition-colors"
            >
              <ScanFace className="w-4 h-4" />
              Try Face Emotion
            </button>
            <button
              type="button"
              onClick={() => onNavigate('voice')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#171512] dark:text-[#F4DC8B] border gold-border rounded-xl hover:bg-[#D4AF37]/10 transition-colors"
            >
              <Mic className="w-4 h-4" />
              Try Voice Studio
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Charts row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-display font-semibold text-[#171512] dark:text-[#F5F1E6]">
                  14-Day Analysis Activity
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('analytics')}
                  className="text-xs font-medium text-[#9A7008] dark:text-[#E5C158] hover:underline"
                >
                  Full analytics
                </button>
              </div>
              <ChartCanvas
                type="line"
                height={230}
                ariaLabel="14-day analysis activity chart"
                data={{
                  labels: analytics.activityTimeline.map((d) => formatShortDate(d.date)),
                  datasets: [
                    {
                      label: 'Analyses',
                      data: analytics.activityTimeline.map((d) => d.count),
                      borderColor: '#D4AF37',
                      backgroundColor: 'rgba(212, 175, 55, 0.16)',
                      fill: true,
                      tension: 0.32,
                      pointRadius: 3.5,
                    },
                  ],
                }}
                options={{ plugins: { legend: { display: false } } }}
              />
            </div>

            <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-6">
              <h2 className="text-sm font-display font-semibold text-[#171512] dark:text-[#F5F1E6] mb-4">
                Mood Distribution
              </h2>
              <ChartCanvas
                type="doughnut"
                height={230}
                ariaLabel="Mood distribution donut chart"
                data={{
                  labels: analytics.moodDistribution.map((m) => m.label),
                  datasets: [
                    {
                      data: analytics.moodDistribution.map((m) => m.count),
                      backgroundColor: analytics.moodDistribution.map((m) => moodChartColor(m.label)),
                      borderWidth: 0,
                    },
                  ],
                }}
                options={{ plugins: { legend: { position: 'bottom' } } }}
              />
            </div>
          </div>

          {/* Recent analyses table */}
          <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b gold-border flex items-center justify-between">
              <h2 className="text-sm font-display font-semibold text-[#171512] dark:text-[#F5F1E6]">
                Recent Analyses
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="text-xs font-medium text-[#9A7008] dark:text-[#E5C158] hover:underline"
              >
                View all history
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b gold-border text-xs text-[#7A705D] dark:text-[#A89E88]">
                    <th className="text-left font-medium px-6 py-3">Sentence</th>
                    <th className="text-left font-medium px-4 py-3">Mood</th>
                    <th className="text-left font-medium px-4 py-3">Sentiment</th>
                    <th className="text-left font-medium px-4 py-3">Intent</th>
                    <th className="text-right font-medium px-4 py-3">Confidence</th>
                    <th className="text-right font-medium px-6 py-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DEC8]/60 dark:divide-[#242018]">
                  {recent.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => onInspectRecord(row)}
                      className="cursor-pointer hover:bg-[#D4AF37]/6 transition-colors"
                    >
                      <td className="px-6 py-3 max-w-md">
                        <div className="flex items-center gap-2 min-w-0">
                          {row.isFavorite && (
                            <Bookmark className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" fill="currentColor" />
                          )}
                          <span className="truncate text-[#171512] dark:text-[#EDE6D4]">{row.text}</span>
                        </div>
                      </td>
                      <td className={`px-4 py-3 font-medium whitespace-nowrap ${moodTextClass(row.mood)}`}>
                        <span className="mr-1.5" aria-hidden="true">{moodEmoji(row.mood)}</span>
                        {row.mood}
                      </td>
                      <td className={`px-4 py-3 whitespace-nowrap ${sentimentTextClass(row.sentiment)}`}>
                        <span className="mr-1.5" aria-hidden="true">{sentimentEmoji(row.sentiment)}</span>
                        {row.sentiment}
                      </td>
                      <td className="px-4 py-3 text-[#5A5243] dark:text-[#C5B99E] whitespace-nowrap">
                        <span className="mr-1.5" aria-hidden="true">{intentEmoji(row.intent)}</span>
                        {row.intent}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#171512] dark:text-[#EDE6D4] whitespace-nowrap">
                        {formatPct(row.moodConfidence)}
                      </td>
                      <td className="px-6 py-3 text-right text-xs font-mono text-[#7A705D] dark:text-[#9C927C] whitespace-nowrap">
                        {formatDateTime(row.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
