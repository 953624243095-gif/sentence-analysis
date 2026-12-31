import { useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Printer,
  Share2,
  XCircle,
} from 'lucide-react';
import type { AnalysisPrediction, AnalysisRecord } from '../../shared/types';
import {
  emotionEmoji,
  formatDateTime,
  formatPct,
  intentEmoji,
  moodChartColor,
  moodEmoji,
  moodSurfaceClass,
  moodTextClass,
  sentimentEmoji,
  sentimentTextClass,
} from '../lib/styles';
import { downloadAnalysesCsv, downloadJsonFile } from '../lib/api';

interface AnalysisReportViewProps {
  result: AnalysisPrediction | AnalysisRecord;
  text: string;
  compact?: boolean;
  onToggleFavorite?: (record: AnalysisRecord) => void;
  onToggleShare?: (record: AnalysisRecord, enable: boolean) => void;
  onNotify?: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

function isStoredRecord(r: AnalysisPrediction | AnalysisRecord): r is AnalysisRecord {
  return 'id' in r && typeof r.id === 'string';
}

export function AnalysisReportView({
  result,
  text,
  compact = false,
  onToggleFavorite,
  onToggleShare,
  onNotify,
}: AnalysisReportViewProps) {
  const [copiedKey, setCopiedKey] = useState<'json' | 'share' | null>(null);
  const stored = isStoredRecord(result);

  const shareUrl =
    stored && result.isShared && result.shareToken
      ? `${window.location.origin}${window.location.pathname}?share=${result.shareToken}`
      : null;

  const copyText = async (content: string, key: 'json' | 'share', label: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
      onNotify?.(label, 'success');
    } catch {
      onNotify?.('Clipboard permission denied in this browser.', 'error');
    }
  };

  const renderProbBars = (items: { label: string; probability: number }[], accentColor?: string) => (
    <div className="space-y-2.5">
      {items.slice(0, 6).map((item, idx) => (
        <div key={item.label} className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className={idx === 0 ? 'font-semibold text-slate-900 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'}>
              {item.label}
            </span>
            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
              {formatPct(item.probability)}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${Math.max(1.5, Math.round(item.probability * 100))}%`,
                backgroundColor:
                  idx === 0
                    ? accentColor || moodChartColor(item.label)
                    : '#94A3B8',
                opacity: idx === 0 ? 1 : 0.45,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header summary strip */}
      <div
        className={`bg-gradient-to-br ${moodSurfaceClass(result.mood)} bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-2xl p-6 shadow-sm`}
      >
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 pb-5 border-b border-slate-200/80 dark:border-slate-800">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Classical ML output</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{result.modelVersion}</span>
              {result.deepInsights && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#9A7008] dark:text-[#E5C158] font-medium">✨ Includes Gemini deep analysis</span>
                </>
              )}
              {stored && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatDateTime(result.createdAt)}</span>
                </>
              )}
            </div>
            <p className="text-base text-slate-900 dark:text-slate-100 leading-relaxed max-w-3xl break-words">
              {text}
            </p>
          </div>

          {!compact && (
            <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
              {stored && onToggleFavorite && (
                <button
                  type="button"
                  onClick={() => onToggleFavorite(result)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    result.isFavorite
                      ? 'bg-[#D4AF37] text-[#110F0B] border-[#D4AF37] font-semibold'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" fill={result.isFavorite ? 'currentColor' : 'none'} />
                  {result.isFavorite ? 'Saved' : 'Save'}
                </button>
              )}
              {stored && onToggleShare && (
                <button
                  type="button"
                  onClick={() => onToggleShare(result, !result.isShared)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    result.isShared
                      ? 'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-600 dark:border-emerald-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {result.isShared ? <XCircle className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                  {result.isShared ? 'Revoke link' : 'Share'}
                </button>
              )}
              {stored && (
                <button
                  type="button"
                  onClick={() => {
                    downloadAnalysesCsv([result], `analysis-${result.id.slice(0, 8)}.csv`);
                    onNotify?.('CSV report downloaded.', 'success');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    JSON.stringify({ ...result, text }, null, 2),
                    'json',
                    'Copied JSON analysis payload.'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                {copiedKey === 'json' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                JSON
              </button>
              {stored && (
                <button
                  type="button"
                  onClick={() => downloadJsonFile({ ...result, text }, `analysis-${result.id.slice(0, 8)}.json`)}
                  className="sr-only"
                >
                  Download JSON
                </button>
              )}
            </div>
          )}
        </div>

        {/* Shareable link panel when explicitly opted-in */}
        {shareUrl && (
          <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 no-print">
            <div className="flex items-center gap-2 min-w-0 text-xs text-slate-700 dark:text-slate-300">
              <Link2 className="w-4 h-4 text-[#9A7008] dark:text-[#E5C158] shrink-0" />
              <span className="truncate font-mono">{shareUrl}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => copyText(shareUrl, 'share', 'Public share link copied.')}
                className="px-2.5 py-1 text-xs font-medium rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {copiedKey === 'share' ? 'Copied' : 'Copy link'}
              </button>
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#9A7008] dark:text-[#E5C158] hover:underline whitespace-nowrap"
              >
                Open <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        )}

        {/* Primary 4-column classification grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-6">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">Mood</div>
            <div className={`text-2xl font-display font-bold flex items-center gap-2 ${moodTextClass(result.mood)}`}>
              <span className="text-2xl" aria-hidden="true">{moodEmoji(result.mood)}</span>
              <span>{result.mood}</span>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatPct(result.moodConfidence)} confidence
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">Sentiment</div>
            <div className={`text-2xl font-display font-bold flex items-center gap-2 ${sentimentTextClass(result.sentiment)}`}>
              <span className="text-2xl" aria-hidden="true">{sentimentEmoji(result.sentiment)}</span>
              <span>{result.sentiment}</span>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatPct(result.sentimentConfidence)} confidence
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">Emotion</div>
            <div className="text-2xl font-display font-bold flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <span className="text-2xl" aria-hidden="true">{emotionEmoji(result.emotion)}</span>
              <span>{result.emotion}</span>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatPct(result.emotionConfidence)} confidence
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">Intent</div>
            <div className="text-2xl font-display font-bold flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <span className="text-2xl" aria-hidden="true">{intentEmoji(result.intent)}</span>
              <span>{result.intent}</span>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatPct(result.intentConfidence)} confidence
            </div>
          </div>
        </div>

        {/* Grounded explanation */}
        <p className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {result.explanation}
        </p>
      </div>

      {/* ML Probability distributions + Keywords */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Mood Probabilities
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">ML softmax</span>
          </div>
          {renderProbBars(result.moodProbabilities)}
        </div>

        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Intent Probabilities
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">ML softmax</span>
          </div>
          {renderProbBars(result.intentProbabilities, '#D4AF37')}
        </div>

        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Feature Contributions
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">TF-IDF · Weight</span>
          </div>
          {result.keywords.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No strong overlapping vocabulary tokens were found in the trained corpus.
            </p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E6DEC8] dark:border-[#2A251B] text-slate-500 dark:text-slate-400">
                  <th className="text-left font-medium pb-2">Token</th>
                  <th className="text-right font-medium pb-2">TF-IDF</th>
                  <th className="text-right font-medium pb-2">Impact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {result.keywords.slice(0, 6).map((kw) => (
                  <tr key={kw.term}>
                    <td className="py-1.5 font-medium text-slate-800 dark:text-slate-200">{kw.term}</td>
                    <td className="py-1.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {kw.tfidfScore.toFixed(3)}
                    </td>
                    <td
                      className={`py-1.5 text-right font-mono tabular-nums ${
                        kw.weightContribution > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : kw.weightContribution < 0
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-slate-500'
                      }`}
                    >
                      {kw.weightContribution > 0 ? '+' : ''}
                      {kw.weightContribution.toFixed(3)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Rule-based linguistic statistics (clearly separated from ML) */}
      <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
            Linguistic Statistics
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Rule-based text heuristics (separate from ML weights)
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4 text-sm">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Words</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {result.statistics.wordCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Characters</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {result.statistics.characterCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Sentences</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {result.statistics.sentenceCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Avg Word Length</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {result.statistics.avgWordLength}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Readability Grade</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {result.statistics.readabilityGrade}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Lexical Diversity</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {result.statistics.lexicalDiversity}
            </div>
          </div>
        </div>
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span>Exclamations: {result.statistics.exclamationCount}</span>
          <span aria-hidden="true">·</span>
          <span>Questions: {result.statistics.questionMarkCount}</span>
          <span aria-hidden="true">·</span>
          <span>Uppercase ratio: {(result.statistics.uppercaseRatio * 100).toFixed(1)}%</span>
          <span aria-hidden="true">·</span>
          <span>
            Negation:{' '}
            {result.statistics.hasNegation
              ? result.statistics.negationTokens.join(', ')
              : 'None detected'}
          </span>
          {result.statistics.intensifierTokens.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>Intensifiers: {result.statistics.intensifierTokens.join(', ')}</span>
            </>
          )}
        </div>
      </div>

      {/* Deep Contextual Analysis section (Gemini API — distinctly labeled) */}
      {result.deepInsights && (
        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E6DEC8] dark:border-[#2A251B]">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Deep Contextual Reasoning
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {result.deepInsights.engine} — complements classical TF-IDF statistics with discourse understanding
              </p>
            </div>
            <span className="text-xs font-medium text-[#9A7008] dark:text-[#E5C158]">
              Sarcasm / Irony: {result.deepInsights.sarcasmOrIrony.likelihood}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Contextual Summary</div>
              <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {result.deepInsights.contextualSummary}
              </p>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Underlying Subtext</div>
              <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {result.deepInsights.subtext}
              </p>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Intent Reasoning</div>
              <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {result.deepInsights.intentReasoning}
              </p>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Audience Impact</div>
              <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {result.deepInsights.audienceImpact}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Sarcasm & Irony Check</div>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {result.deepInsights.sarcasmOrIrony.reasoning}
              </p>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Emotional Shifts</div>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {result.deepInsights.emotionalShifts}
              </p>
            </div>
          </div>

          {(result.deepInsights.toneNuances.length > 0 || result.deepInsights.linguisticMarkers.length > 0) && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
              {result.deepInsights.toneNuances.length > 0 && (
                <div>
                  <span className="font-medium text-slate-800 dark:text-slate-200">Tone nuances: </span>
                  {result.deepInsights.toneNuances.join(' · ')}
                </div>
              )}
              {result.deepInsights.linguisticMarkers.length > 0 && (
                <div>
                  <span className="font-medium text-slate-800 dark:text-slate-200">Markers: </span>
                  {result.deepInsights.linguisticMarkers.join(' · ')}
                </div>
              )}
            </div>
          )}

          {result.deepInsights.suggestedRewrites.length > 0 && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Suggested Rewrites</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {result.deepInsights.suggestedRewrites.map((rw) => (
                  <div
                    key={rw.label}
                    className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 space-y-1"
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{rw.label}</div>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{rw.text}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
