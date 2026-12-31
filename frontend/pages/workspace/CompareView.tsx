import { useState } from 'react';
import { ArrowLeftRight, Loader2 } from 'lucide-react';
import type { AnalysisPrediction } from '../../../shared/types';
import { apiFetch } from '../../lib/api';
import {
  emotionEmoji,
  formatPct,
  intentEmoji,
  moodEmoji,
  moodTextClass,
  sentimentEmoji,
  sentimentTextClass,
} from '../../lib/styles';

interface CompareResponse {
  textA: string;
  textB: string;
  analysisA: AnalysisPrediction;
  analysisB: AnalysisPrediction;
  diff: {
    moodChanged: boolean;
    sentimentChanged: boolean;
    emotionChanged: boolean;
    intentChanged: boolean;
    confidenceDelta: number;
    wordCountDelta: number;
    readabilityDelta: number;
    sharedKeywords: string[];
    uniqueToA: string[];
    uniqueToB: string[];
  };
}

export function CompareView() {
  const [textA, setTextA] = useState(
    'Your delayed shipment is completely unacceptable and I demand a refund right now!'
  );
  const [textB, setTextB] = useState(
    'Could you please share an updated delivery date for my delayed order? Thank you for checking.'
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompareResponse | null>(null);

  async function handleCompare() {
    setError(null);
    if (textA.trim().length < 3 || textB.trim().length < 3) {
      setError('Both Sentence A and Sentence B require at least 3 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<CompareResponse>('/api/v1/analysis/compare', {
        method: 'POST',
        body: JSON.stringify({ textA: textA.trim(), textB: textB.trim() }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            Compare Text
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Inspect tone shifts, intent divergence, and keyword overlap between two sentence drafts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setTextA(textB);
            setTextB(textA);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11100D] hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg self-start sm:self-auto"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          Swap inputs
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Sentence A</span>
            <span className="font-mono tabular-nums">{textA.length} chars</span>
          </div>
          <textarea
            value={textA}
            onChange={(e) => setTextA(e.target.value)}
            rows={4}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] p-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/30 focus:border-[#D4AF37]"
          />
        </div>
        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Sentence B</span>
            <span className="font-mono tabular-nums">{textB.length} chars</span>
          </div>
          <textarea
            value={textB}
            onChange={(e) => setTextB(e.target.value)}
            rows={4}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] p-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/30 focus:border-[#D4AF37]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {error ? <p className="text-xs text-red-700 dark:text-red-400">{error}</p> : <span />}
        <button
          type="button"
          disabled={loading}
          onClick={handleCompare}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold gold-btn disabled:opacity-60 rounded-lg transition-colors"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          {loading ? 'Comparing...' : 'Compare Sentences'}
        </button>
      </div>

      {result && (
        <div className="space-y-6">
          {/* Delta Table */}
          <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E6DEC8] dark:border-[#2A251B]">
              <h2 className="text-sm font-display font-semibold">Side-by-Side Comparison</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E6DEC8] dark:border-[#2A251B] text-xs text-slate-500 dark:text-slate-400">
                    <th className="text-left font-medium px-6 py-3">Dimension</th>
                    <th className="text-left font-medium px-4 py-3">Sentence A</th>
                    <th className="text-left font-medium px-4 py-3">Sentence B</th>
                    <th className="text-left font-medium px-6 py-3">Shift</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  <tr>
                    <td className="px-6 py-3 text-slate-500 dark:text-slate-400">Mood</td>
                    <td className={`px-4 py-3 font-semibold ${moodTextClass(result.analysisA.mood)}`}>
                      <span className="mr-1.5" aria-hidden="true">{moodEmoji(result.analysisA.mood)}</span>
                      {result.analysisA.mood}{' '}
                      <span className="font-mono text-xs font-normal text-slate-500">
                        ({formatPct(result.analysisA.moodConfidence)})
                      </span>
                    </td>
                    <td className={`px-4 py-3 font-semibold ${moodTextClass(result.analysisB.mood)}`}>
                      <span className="mr-1.5" aria-hidden="true">{moodEmoji(result.analysisB.mood)}</span>
                      {result.analysisB.mood}{' '}
                      <span className="font-mono text-xs font-normal text-slate-500">
                        ({formatPct(result.analysisB.moodConfidence)})
                      </span>
                    </td>
                    <td className="px-6 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {result.diff.moodChanged ? `${result.analysisA.mood} → ${result.analysisB.mood}` : 'Unchanged'}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3 text-slate-500 dark:text-slate-400">Sentiment</td>
                    <td className={`px-4 py-3 font-medium ${sentimentTextClass(result.analysisA.sentiment)}`}>
                      <span className="mr-1.5" aria-hidden="true">{sentimentEmoji(result.analysisA.sentiment)}</span>
                      {result.analysisA.sentiment}
                    </td>
                    <td className={`px-4 py-3 font-medium ${sentimentTextClass(result.analysisB.sentiment)}`}>
                      <span className="mr-1.5" aria-hidden="true">{sentimentEmoji(result.analysisB.sentiment)}</span>
                      {result.analysisB.sentiment}
                    </td>
                    <td className="px-6 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {result.diff.sentimentChanged ? `${result.analysisA.sentiment} → ${result.analysisB.sentiment}` : 'Unchanged'}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3 text-slate-500 dark:text-slate-400">Emotion</td>
                    <td className="px-4 py-3">
                      <span className="mr-1.5" aria-hidden="true">{emotionEmoji(result.analysisA.emotion)}</span>
                      {result.analysisA.emotion}
                    </td>
                    <td className="px-4 py-3">
                      <span className="mr-1.5" aria-hidden="true">{emotionEmoji(result.analysisB.emotion)}</span>
                      {result.analysisB.emotion}
                    </td>
                    <td className="px-6 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {result.diff.emotionChanged ? `${result.analysisA.emotion} → ${result.analysisB.emotion}` : 'Unchanged'}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3 text-slate-500 dark:text-slate-400">Intent</td>
                    <td className="px-4 py-3">
                      <span className="mr-1.5" aria-hidden="true">{intentEmoji(result.analysisA.intent)}</span>
                      {result.analysisA.intent}
                    </td>
                    <td className="px-4 py-3">
                      <span className="mr-1.5" aria-hidden="true">{intentEmoji(result.analysisB.intent)}</span>
                      {result.analysisB.intent}
                    </td>
                    <td className="px-6 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {result.diff.intentChanged ? `${result.analysisA.intent} → ${result.analysisB.intent}` : 'Unchanged'}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3 text-slate-500 dark:text-slate-400">Word Count</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{result.analysisA.statistics.wordCount}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{result.analysisB.statistics.wordCount}</td>
                    <td className="px-6 py-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                      {result.diff.wordCountDelta >= 0 ? `+${result.diff.wordCountDelta}` : result.diff.wordCountDelta} words
                    </td>
                  </tr>
                  <tr>
                    <td className="px-6 py-3 text-slate-500 dark:text-slate-400">Readability Grade</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{result.analysisA.statistics.readabilityGrade}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{result.analysisB.statistics.readabilityGrade}</td>
                    <td className="px-6 py-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                      {result.diff.readabilityDelta >= 0 ? `+${result.diff.readabilityDelta}` : result.diff.readabilityDelta}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Shared Keywords</div>
              <p className="text-sm text-slate-800 dark:text-slate-200">
                {result.diff.sharedKeywords.length ? result.diff.sharedKeywords.join(' · ') : 'No overlap'}
              </p>
            </div>
            <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Unique to A</div>
              <p className="text-sm text-slate-800 dark:text-slate-200">
                {result.diff.uniqueToA.length ? result.diff.uniqueToA.join(' · ') : 'None'}
              </p>
            </div>
            <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Unique to B</div>
              <p className="text-sm text-slate-800 dark:text-slate-200">
                {result.diff.uniqueToB.length ? result.diff.uniqueToB.join(' · ') : 'None'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
