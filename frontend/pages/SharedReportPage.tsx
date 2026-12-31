import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { AnalysisPrediction } from '../../shared/types';
import { apiFetch } from '../lib/api';
import { LogoMark } from '../components/Logo';
import { AnalysisReportView } from '../components/AnalysisReportView';

interface SharedPayload extends AnalysisPrediction {
  id: string;
  text: string;
  mode: 'ml' | 'deep';
  createdAt: string;
}

export function SharedReportPage({
  token,
  onGoHome,
}: {
  token: string;
  onGoHome: () => void;
}) {
  const [data, setData] = useState<SharedPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<SharedPayload>(`/api/v1/shared/${encodeURIComponent(token)}`)
      .then((res) => setData(res))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Shared report not found.')
      )
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <div className="min-h-screen bg-[#FAF8F3] dark:bg-[#0B0A08] text-slate-900 dark:text-slate-100">
      <header className="border-b border-[#E6DEC8] dark:border-[#2A251B] bg-white dark:bg-[#11100D]">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2.5 font-display font-bold">
            <LogoMark className="w-6 h-6" />
            Sentence Analysis AI
          </div>
          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Open platform
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-10">
        {loading && (
          <div className="space-y-4">
            <div className="h-32 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
            <div className="h-64 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
          </div>
        )}
        {!loading && error && (
          <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-10 text-center space-y-3">
            <h1 className="text-xl font-display font-bold">Shared report unavailable</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">{error}</p>
            <button
              type="button"
              onClick={onGoHome}
              className="mt-2 px-4 py-2 text-xs font-semibold gold-btn rounded-xl"
            >
              Return home
            </button>
          </div>
        )}
        {!loading && data && (
          <div className="space-y-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Public read-only report shared explicitly by its author · Owner identity hidden
            </div>
            <AnalysisReportView result={data} text={data.text} compact />
          </div>
        )}
      </main>
    </div>
  );
}
