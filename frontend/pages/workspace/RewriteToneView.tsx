import { useState } from 'react';
import { Check, Copy, Loader2, Send, Wand2 } from 'lucide-react';
import type { AnalysisPrediction } from '../../../shared/types';
import { apiFetch } from '../../lib/api';
import {
  formatPct,
  moodEmoji,
  moodTextClass,
  SAMPLE_SENTENCES,
  sentimentEmoji,
  sentimentTextClass,
} from '../../lib/styles';
import { TiltCard } from '../../components/TiltCard';
import { LiveMoodEmoji } from '../../components/LiveMoodEmoji';

interface RewriteResponse {
  originalText: string;
  originalAnalysis: AnalysisPrediction;
  engine: 'Gemini Tone Studio' | 'Rule-Based Refiner';
  variations: {
    tone: string;
    description: string;
    text: string;
    analysis: AnalysisPrediction;
  }[];
}

interface RewriteToneViewProps {
  onSendTextToAnalyzer: (text: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const TONE_ICONS: Record<string, string> = {
  Professional: '💼',
  Friendly: '😊',
  Empathetic: '🤝',
  Confident: '🏆',
  Concise: '⚡',
  Academic: '🎓',
};

export function RewriteToneView({ onSendTextToAnalyzer, onNotify }: RewriteToneViewProps) {
  const [text, setText] = useState(SAMPLE_SENTENCES[1].text);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<RewriteResponse | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  async function handleGenerate() {
    setError(null);
    if (text.trim().length < 3) {
      setError('Enter at least 3 characters to transform.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<RewriteResponse>('/api/v1/analysis/rewrite', {
        method: 'POST',
        body: JSON.stringify({ text: text.trim() }),
      });
      setData(res);
      onNotify(`Generated 6 tone variations via ${res.engine}.`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate tone rewrites.');
    } finally {
      setLoading(false);
    }
  }

  async function copyText(val: string, idx: number) {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedIdx(idx);
      onNotify('Copied rewrite to clipboard.', 'success');
      setTimeout(() => setCopiedIdx(null), 1600);
    } catch {
      onNotify('Could not copy automatically.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-[#171512] dark:text-[#F5F1E6] flex items-center gap-2.5">
          <span>🪄</span>
          <span>Tone Transformer</span>
        </h1>
        <p className="text-sm text-[#5A5243] dark:text-[#B8AE96] mt-1">
          Rewrite any sentence into 6 executive, warm, empathetic, confident, concise, or academic variations — each scored live by our ML model to show exact mood &amp; sentiment shifts.
        </p>
      </div>

      <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-6 space-y-4 gold-surface">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="rewrite-input" className="text-xs font-medium text-[#5A5243] dark:text-[#B8AE96]">
            Original sentence to transform
          </label>
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_SENTENCES.slice(0, 3).map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => setText(s.text)}
                className="px-2.5 py-1 text-xs rounded-lg bg-[#F3EFE4] dark:bg-[#1B1812] text-[#4E4638] dark:text-[#DFD4B8] hover:bg-[#D4AF37]/20 transition-colors"
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <LiveMoodEmoji text={text} compact />

        <textarea
          id="rewrite-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !loading) {
              e.preventDefault();
              void handleGenerate();
            }
          }}
          rows={3}
          maxLength={1500}
          placeholder="Paste a blunt email, angry feedback, or rough note (Ctrl+Enter to transform)..."
          className="w-full rounded-xl border border-[#E6DEC8] dark:border-[#2C271E] bg-[#FAF8F3] dark:bg-[#0B0A08] px-4 py-3 text-sm text-[#171512] dark:text-[#F5F1E6] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/35 focus:border-[#D4AF37]"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-mono text-[#7A705D] dark:text-[#9C927C]">
            {text.length} / 1500 chars
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm rounded-xl gold-btn disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            {loading ? 'Transforming...' : 'Transform into 6 Tones'}
          </button>
        </div>

        {error && (
          <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl px-3.5 py-2.5">
            {error}
          </div>
        )}
      </div>

      {data && (
        <div className="space-y-5">
          {/* Original Baseline Strip */}
          <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7A705D] dark:text-[#A89E88]">
                Original Baseline · Engine: {data.engine}
              </div>
              <p className="text-sm text-[#171512] dark:text-[#F5F1E6] mt-1">{data.originalText}</p>
            </div>
            <div className="flex items-center gap-3 shrink-0 text-xs">
              <span className={`font-semibold ${moodTextClass(data.originalAnalysis.mood)}`}>
                {moodEmoji(data.originalAnalysis.mood)} {data.originalAnalysis.mood}
              </span>
              <span className="text-[#D4AF37]/50">·</span>
              <span className={`font-semibold ${sentimentTextClass(data.originalAnalysis.sentiment)}`}>
                {sentimentEmoji(data.originalAnalysis.sentiment)} {data.originalAnalysis.sentiment}
              </span>
              <span className="font-mono gold-text font-semibold">
                {formatPct(data.originalAnalysis.moodConfidence)}
              </span>
            </div>
          </div>

          {/* 3D Tilt Variation Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {data.variations.map((v, idx) => {
              const shifted = v.analysis.sentiment !== data.originalAnalysis.sentiment;
              return (
                <TiltCard
                  key={`${v.tone}-${idx}`}
                  maxTilt={4.5}
                  className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 flex flex-col justify-between gap-4 gold-surface"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-display font-bold text-[#171512] dark:text-[#F4DC8B] flex items-center gap-1.5">
                          <span>{TONE_ICONS[v.tone] || '✨'}</span>
                          <span>{v.tone}</span>
                        </div>
                        <div className="text-[11px] text-[#7A705D] dark:text-[#9C927C]">
                          {v.description}
                        </div>
                      </div>
                      {shifted && (
                        <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-[#D4AF37]/15 text-[#9A7008] dark:text-[#F4DC8B]">
                          Shifted
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[#171512] dark:text-[#F2ECE0] leading-relaxed">
                      “{v.text}”
                    </p>
                  </div>

                  <div className="space-y-3 pt-3 border-t gold-border">
                    <div className="flex items-center justify-between text-xs">
                      <span className={moodTextClass(v.analysis.mood)}>
                        {moodEmoji(v.analysis.mood)} {v.analysis.mood}
                      </span>
                      <span className={sentimentTextClass(v.analysis.sentiment)}>
                        {sentimentEmoji(v.analysis.sentiment)} {v.analysis.sentiment}
                      </span>
                      <span className="font-mono text-[#7A705D] dark:text-[#B8AE96]">
                        {formatPct(v.analysis.moodConfidence)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyText(v.text, idx)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg border border-[#E6DEC8] dark:border-[#2C271E] text-[#5A5243] dark:text-[#D5C9A8] hover:border-[#D4AF37]/60"
                      >
                        {copiedIdx === idx ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedIdx === idx ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSendTextToAnalyzer(v.text)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs rounded-lg gold-btn"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Analyze
                      </button>
                    </div>
                  </div>
                </TiltCard>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
