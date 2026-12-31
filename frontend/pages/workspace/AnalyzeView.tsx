import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff, RotateCcw } from 'lucide-react';
import type { AnalysisMode, AnalysisRecord, PaginatedResponse } from '../../../shared/types';
import { apiFetch } from '../../lib/api';
import { getSpeechRecognitionCtor, type SpeechRecognitionInstance } from '../../lib/speech';
import { SAMPLE_SENTENCES } from '../../lib/styles';
import { AnalysisReportView } from '../../components/AnalysisReportView';
import { LiveMoodEmoji } from '../../components/LiveMoodEmoji';

interface AnalyzeViewProps {
  defaultMode: AnalysisMode;
  deepAvailable: boolean;
  initialRecord?: AnalysisRecord | null;
  initialText?: string | null;
  onConsumeInitialText?: () => void;
  onRecordChanged: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function AnalyzeView({
  defaultMode,
  deepAvailable,
  initialRecord = null,
  initialText = null,
  onConsumeInitialText,
  onRecordChanged,
  onNotify,
}: AnalyzeViewProps) {
  const [text, setText] = useState(initialText || initialRecord?.text || '');
  const [mode, setMode] = useState<AnalysisMode>(defaultMode);
  const [saveToHistory, setSaveToHistory] = useState(true);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisRecord | null>(initialRecord);
  const [recentInputs, setRecentInputs] = useState<AnalysisRecord[]>([]);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    if (initialRecord) {
      setText(initialRecord.text);
      setResult(initialRecord);
      setMode(initialRecord.mode);
    }
  }, [initialRecord]);

  useEffect(() => {
    if (initialText) {
      setText(initialText);
      setResult(null);
      onConsumeInitialText?.();
    }
  }, [initialText, onConsumeInitialText]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
    };
  }, []);

  const loadRecent = () => {
    apiFetch<PaginatedResponse<AnalysisRecord>>('/api/v1/history?page=1&pageSize=4')
      .then((res) => setRecentInputs(res.items))
      .catch(() => {});
  };

  useEffect(() => {
    loadRecent();
  }, []);

  function toggleInlineMic() {
    setError(null);
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Live mic dictation is unavailable in this browser. Open Voice Studio for audio recording.');
      return;
    }
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = 'en-US';
    rec.onresult = (ev) => {
      let chunk = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) {
          chunk += `${ev.results[i][0]?.transcript || ''} `;
        }
      }
      if (chunk.trim()) {
        setText((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${chunk.trim()}`);
      }
    };
    rec.onerror = () => {
      setListening(false);
      setError('Microphone access was blocked or unavailable.');
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
    onNotify('Listening via microphone…', 'info');
  }

  const trimmed = text.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
  const charCount = text.length;
  const sentenceCount = trimmed ? Math.max(1, trimmed.split(/[.!?]+/).filter((s) => s.trim()).length) : 0;

  async function handleAnalyze() {
    setError(null);
    if (trimmed.length < 3) {
      setError('Please enter at least 3 characters before running analysis.');
      return;
    }
    setLoading(true);
    try {
      const rec = await apiFetch<AnalysisRecord>('/api/v1/analysis', {
        method: 'POST',
        body: JSON.stringify({
          text: trimmed,
          mode,
          save: saveToHistory,
        }),
      });
      setResult(rec);
      if (saveToHistory) {
        onRecordChanged();
        loadRecent();
      }
      onNotify(
        mode === 'deep'
          ? 'Deep contextual analysis completed. ✨'
          : 'Sentence classified with TF-IDF + Logistic Regression.',
        'success'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze sentence.');
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleFavorite(record: AnalysisRecord) {
    try {
      const updated = await apiFetch<AnalysisRecord>(`/api/v1/history/${record.id}/favorite`, {
        method: 'POST',
      });
      setResult(updated);
      onRecordChanged();
      onNotify(updated.isFavorite ? 'Saved to favorites.' : 'Removed from favorites.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update favorite.', 'error');
    }
  }

  async function handleToggleShare(record: AnalysisRecord, enable: boolean) {
    try {
      const updated = await apiFetch<AnalysisRecord>(`/api/v1/history/${record.id}/share`, {
        method: 'POST',
        body: JSON.stringify({ enable }),
      });
      setResult(updated);
      onRecordChanged();
      onNotify(
        enable ? 'Public read-only share link enabled.' : 'Share link revoked.',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update sharing.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#171512] dark:text-[#F5F1E6]">
            {mode === 'deep' ? 'Deep Analysis' : 'New Analysis'}
          </h1>
          <p className="text-sm text-[#5A5243] dark:text-[#B8AE96] mt-1">
            {mode === 'deep'
              ? 'Combines the classical ML baseline with server-side contextual discourse reasoning for subtext, irony, and rewrites.'
              : 'Real-time classification using our trained TF-IDF + Multinomial Logistic Regression model and rule-based heuristics.'}
          </p>
        </div>

        {/* Mode segmented control */}
        <div className="inline-flex items-center p-1 rounded-xl bg-[#EFE9DA] dark:bg-[#191712] border gold-border shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setMode('ml')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              mode === 'ml'
                ? 'bg-white dark:bg-[#242018] text-[#171512] dark:text-[#F5F1E6] shadow-sm'
                : 'text-[#6A604E] dark:text-[#A89E88] hover:text-[#171512] dark:hover:text-[#F5F1E6]'
            }`}
          >
            ML Classifier
          </button>
          <button
            type="button"
            onClick={() => setMode('deep')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              mode === 'deep'
                ? 'bg-white dark:bg-[#242018] text-[#9A7008] dark:text-[#E5C158] shadow-sm'
                : 'text-[#6A604E] dark:text-[#A89E88] hover:text-[#171512] dark:hover:text-[#F5F1E6]'
            }`}
          >
            Deep Contextual
          </button>
        </div>
      </div>

      {mode === 'deep' && !deepAvailable && (
        <div className="px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300/60 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300">
          Deep contextual analysis requires GEMINI_API_KEY configured on the server. Classical ML classification remains fully active.
        </div>
      )}

      {/* Editor Card */}
      <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-6 space-y-4 gold-surface">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="sentence-editor" className="text-xs font-medium text-[#5A5243] dark:text-[#B8AE96]">
            Input sentence or passage (3–4,000 characters)
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {SAMPLE_SENTENCES.slice(0, 5).map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => {
                  setText(s.text);
                  setError(null);
                }}
                className="px-2.5 py-1 text-xs rounded-lg bg-[#F3EFE4] dark:bg-[#1C1A14] text-[#4E4638] dark:text-[#D5C9A8] hover:bg-[#D4AF37]/20 transition-colors whitespace-nowrap"
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <LiveMoodEmoji text={text} />

        <textarea
          id="sentence-editor"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !loading) {
              e.preventDefault();
              void handleAnalyze();
            }
          }}
          rows={5}
          maxLength={4000}
          placeholder="Type, paste, or click Voice Mic below (Ctrl+Enter to analyze)..."
          className="w-full rounded-xl border border-[#E6DEC8] dark:border-[#2C271E] bg-[#FAF8F3] dark:bg-[#0B0A08] px-4 py-3.5 text-base text-[#171512] dark:text-[#F5F1E6] placeholder:text-[#8E846E] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/35 focus:border-[#D4AF37] leading-relaxed resize-y"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#7A705D] dark:text-[#A89E88]">
            <span className="font-mono tabular-nums">{wordCount} words</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{charCount} chars</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{sentenceCount} sentences</span>
            <label className="inline-flex items-center gap-1.5 ml-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={saveToHistory}
                onChange={(e) => setSaveToHistory(e.target.checked)}
                className="rounded border-[#D4AF37]/50 accent-[#D4AF37]"
              />
              <span>Save to history</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleInlineMic}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
                listening
                  ? 'border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  : 'border-[#D4AF37]/40 text-[#9A7008] dark:text-[#E5C158] hover:bg-[#D4AF37]/10'
              }`}
            >
              {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {listening ? 'Stop Mic' : 'Voice Mic'}
            </button>

            <button
              type="button"
              onClick={() => {
                setText('');
                setResult(null);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#7A705D] dark:text-[#9C927C] hover:text-[#171512] dark:hover:text-[#F5F1E6] rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={handleAnalyze}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm rounded-xl gold-btn disabled:opacity-60 whitespace-nowrap"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading
                ? mode === 'deep'
                  ? 'Running deep analysis...'
                  : 'Analyzing...'
                : mode === 'deep'
                  ? 'Run Deep Analysis'
                  : 'Analyze Sentence'}
            </button>
          </div>
        </div>

        {error && (
          <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl px-3.5 py-2.5">
            {error}
          </div>
        )}
      </div>

      {/* Recent inputs quick recall */}
      {!result && recentInputs.length > 0 && (
        <div className="space-y-2.5">
          <h2 className="text-xs font-medium text-[#7A705D] dark:text-[#A89E88]">Recent inputs</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {recentInputs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setText(item.text);
                  setResult(item);
                }}
                className="text-left p-3.5 rounded-xl bg-white dark:bg-[#11100D] border gold-border hover:border-[#D4AF37]/60 transition-colors"
              >
                <p className="text-xs text-[#171512] dark:text-[#EDE6D4] line-clamp-2">{item.text}</p>
                <p className="text-[11px] text-[#7A705D] dark:text-[#A89E88] mt-1.5">
                  {item.mood} · {item.sentiment} · {item.intent}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="h-44 rounded-2xl bg-[#EFE9DA] dark:bg-[#191712] animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="h-52 rounded-2xl bg-[#EFE9DA] dark:bg-[#191712] animate-pulse" />
            <div className="h-52 rounded-2xl bg-[#EFE9DA] dark:bg-[#191712] animate-pulse" />
            <div className="h-52 rounded-2xl bg-[#EFE9DA] dark:bg-[#191712] animate-pulse" />
          </div>
        </div>
      )}

      {/* Structured Report */}
      {!loading && result && (
        <AnalysisReportView
          result={result}
          text={result.text}
          onToggleFavorite={handleToggleFavorite}
          onToggleShare={handleToggleShare}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
