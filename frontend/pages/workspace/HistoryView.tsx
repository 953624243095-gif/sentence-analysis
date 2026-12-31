import { useCallback, useEffect, useState } from 'react';
import { Bookmark, ChevronLeft, ChevronRight, Download, Search, Trash2, X } from 'lucide-react';
import {
  INTENT_LABELS,
  MOOD_LABELS,
  SENTIMENT_LABELS,
  type AnalysisRecord,
  type PaginatedResponse,
} from '../../../shared/types';
import { apiFetch, downloadAnalysesCsv } from '../../lib/api';
import {
  formatDateTime,
  formatPct,
  intentEmoji,
  moodEmoji,
  moodTextClass,
  sentimentEmoji,
  sentimentTextClass,
} from '../../lib/styles';
import { AnalysisReportView } from '../../components/AnalysisReportView';

interface HistoryViewProps {
  favoritesOnly?: boolean;
  refreshTick: number;
  onChanged: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function HistoryView({
  favoritesOnly = false,
  refreshTick,
  onChanged,
  onNotify,
}: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [mood, setMood] = useState('all');
  const [sentiment, setSentiment] = useState('all');
  const [intent, setIntent] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaginatedResponse<AnalysisRecord> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AnalysisRecord | null>(null);

  const loadHistory = useCallback(() => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: '10',
    });
    if (favoritesOnly) params.set('favorites', 'true');
    if (search.trim()) params.set('search', search.trim());
    if (mood !== 'all') params.set('mood', mood);
    if (sentiment !== 'all') params.set('sentiment', sentiment);
    if (intent !== 'all') params.set('intent', intent);

    apiFetch<PaginatedResponse<AnalysisRecord>>(`/api/v1/history?${params.toString()}`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load history.'))
      .finally(() => setLoading(false));
  }, [page, favoritesOnly, search, mood, sentiment, intent]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, refreshTick]);

  useEffect(() => {
    setPage(1);
  }, [search, mood, sentiment, intent, favoritesOnly]);

  async function handleToggleFavorite(record: AnalysisRecord) {
    try {
      const updated = await apiFetch<AnalysisRecord>(`/api/v1/history/${record.id}/favorite`, {
        method: 'POST',
      });
      if (selected?.id === updated.id) setSelected(updated);
      onChanged();
      loadHistory();
      onNotify(updated.isFavorite ? 'Added to favorites.' : 'Removed from favorites.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update favorite.', 'error');
    }
  }

  async function handleToggleShare(record: AnalysisRecord, enable: boolean) {
    try {
      const updated = await apiFetch<AnalysisRecord>(`/api/v1/history/${record.id}/share`, {
        method: 'POST',
        body: JSON.stringify({ enable }),
      });
      if (selected?.id === updated.id) setSelected(updated);
      onChanged();
      loadHistory();
      onNotify(enable ? 'Share link enabled.' : 'Share link revoked.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update sharing.', 'error');
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/api/v1/history/${id}`, { method: 'DELETE' });
      if (selected?.id === id) setSelected(null);
      onChanged();
      loadHistory();
      onNotify('Analysis deleted permanently.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete record.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            {favoritesOnly ? 'Favorites' : 'Analysis History'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {favoritesOnly
              ? 'Important analysis reports you saved for quick reference.'
              : 'Search, filter, paginate, export, and manage your private saved analyses.'}
          </p>
        </div>
        {data && data.items.length > 0 && (
          <button
            type="button"
            onClick={() => {
              downloadAnalysesCsv(data.items, favoritesOnly ? 'favorites-export.csv' : 'history-page-export.csv');
              onNotify('CSV exported.', 'success');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11100D] hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg self-start sm:self-auto"
          >
            <Download className="w-3.5 h-3.5" />
            Export current page CSV
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sentences, moods, keywords..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/30"
          />
        </div>
        <select
          value={mood}
          onChange={(e) => setMood(e.target.value)}
          aria-label="Filter by mood"
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="all">All moods</option>
          {MOOD_LABELS.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <select
          value={sentiment}
          onChange={(e) => setSentiment(e.target.value)}
          aria-label="Filter by sentiment"
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="all">All sentiments</option>
          {SENTIMENT_LABELS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select
          value={intent}
          onChange={(e) => setIntent(e.target.value)}
          aria-label="Filter by intent"
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="all">All intents</option>
          {INTENT_LABELS.map((i) => (
            <option key={i} value={i}>{i}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((k) => (
              <div key={k} className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="p-8 text-sm text-red-700 dark:text-red-400">{error}</div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <div className="text-base font-display font-semibold text-slate-900 dark:text-white">
              {favoritesOnly ? 'No saved favorites yet' : 'No matching analysis records'}
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {favoritesOnly
                ? 'Bookmark any analysis report to pin it here for quick reference.'
                : 'Try adjusting your filters or run a new sentence analysis.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E6DEC8] dark:border-[#2A251B] text-xs text-slate-500 dark:text-slate-400">
                    <th className="text-left font-medium px-5 py-3">Sentence</th>
                    <th className="text-left font-medium px-3 py-3">Mood</th>
                    <th className="text-left font-medium px-3 py-3">Sentiment</th>
                    <th className="text-left font-medium px-3 py-3">Intent</th>
                    <th className="text-right font-medium px-3 py-3">Conf.</th>
                    <th className="text-right font-medium px-3 py-3">Date</th>
                    <th className="text-right font-medium px-5 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {data.items.map((rec) => (
                    <tr
                      key={rec.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-5 py-3 max-w-sm">
                        <button
                          type="button"
                          onClick={() => setSelected(rec)}
                          className="text-left text-slate-800 dark:text-slate-200 hover:text-[#9A7008] dark:hover:text-[#60A5FA] line-clamp-1"
                        >
                          {rec.text}
                        </button>
                      </td>
                      <td className={`px-3 py-3 font-medium whitespace-nowrap ${moodTextClass(rec.mood)}`}>
                        <span className="mr-1.5" aria-hidden="true">{moodEmoji(rec.mood)}</span>
                        {rec.mood}
                      </td>
                      <td className={`px-3 py-3 whitespace-nowrap ${sentimentTextClass(rec.sentiment)}`}>
                        <span className="mr-1.5" aria-hidden="true">{sentimentEmoji(rec.sentiment)}</span>
                        {rec.sentiment}
                      </td>
                      <td className="px-3 py-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        <span className="mr-1.5" aria-hidden="true">{intentEmoji(rec.intent)}</span>
                        {rec.intent}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatPct(rec.moodConfidence)}
                      </td>
                      <td className="px-3 py-3 text-right text-xs font-mono text-slate-500 whitespace-nowrap">
                        {formatDateTime(rec.createdAt)}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleFavorite(rec)}
                            aria-label={rec.isFavorite ? 'Remove favorite' : 'Save favorite'}
                            className={`p-1.5 rounded-md transition-colors ${
                              rec.isFavorite
                                ? 'text-[#9A7008] dark:text-[#E5C158]'
                                : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                            }`}
                          >
                            <Bookmark className="w-4 h-4" fill={rec.isFavorite ? 'currentColor' : 'none'} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(rec.id)}
                            aria-label="Delete record"
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-700 dark:hover:text-red-400 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination bar */}
            <div className="px-5 py-3 border-t border-[#E6DEC8] dark:border-[#2A251B] flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">
                {data.total} total · Page {data.page} of {data.totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={data.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={data.page >= data.totalPages}
                  onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Inspection modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FAF8F3] dark:bg-[#0B0A08] border border-[#E6DEC8] dark:border-[#2A251B] rounded-2xl max-w-4xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between no-print">
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                Analysis Report
              </h2>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close report"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <AnalysisReportView
              result={selected}
              text={selected.text}
              onToggleFavorite={handleToggleFavorite}
              onToggleShare={handleToggleShare}
              onNotify={onNotify}
            />
          </div>
        </div>
      )}
    </div>
  );
}
