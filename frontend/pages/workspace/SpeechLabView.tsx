import { useEffect, useMemo, useState } from 'react';
import {
  Flame,
  Loader2,
  Pause,
  Play,
  Send,
  Square,
  Volume2,
} from 'lucide-react';
import type { AnalysisRecord } from '../../../shared/types';
import { apiFetch } from '../../lib/api';
import {
  formatPct,
  moodChartColor,
  moodEmoji,
  moodTextClass,
  sentimentEmoji,
} from '../../lib/styles';
import { ChartCanvas } from '../../components/ChartCanvas';
import { TiltCard } from '../../components/TiltCard';

interface SpeechLabViewProps {
  onSendTextToAnalyzer: (text: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const FILLER_WORDS = new Set([
  'actually',
  'basically',
  'literally',
  'really',
  'very',
  'just',
  'maybe',
  'perhaps',
  'somewhat',
  'kind',
  'sort',
  'stuff',
  'things',
  'quite',
]);

const PASSIVE_REGEX = /\b(is|are|was|were|be|been|being)\s+([a-z]+ed|written|done|made|seen|given|taken|built|found|sent)\b/gi;

const DEFAULT_PARAGRAPH =
  'Thank you so much for launching our new portal on schedule! However, a few users reported slow loading times during peak traffic hours. What if we add caching before the conference tomorrow? I honestly worry that delays might disappoint our early partners. Still, the design looks genuinely remarkable and I am thrilled about what we can achieve together.';

export function SpeechLabView({ onSendTextToAnalyzer, onNotify }: SpeechLabViewProps) {
  const [text, setText] = useState(DEFAULT_PARAGRAPH);

  // Text-to-Speech state
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceName, setVoiceName] = useState('');
  const [rate, setRate] = useState(1.0);
  const [pitch, setPitch] = useState(1.0);
  const [speaking, setSpeaking] = useState(false);

  // Paragraph heatmap state
  const [heatLoading, setHeatLoading] = useState(false);
  const [heatResults, setHeatResults] = useState<AnalysisRecord[] | null>(null);
  const [heatError, setHeatError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      if (list.length > 0) {
        const preferred = list.find((v) => /en/i.test(v.lang)) || list[0];
        setVoiceName((cur) => cur || preferred.name);
      }
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
      window.speechSynthesis.cancel();
    };
  }, []);

  // Deterministic Writing Health & Clarity Diagnostics
  const health = useMemo(() => {
    const cleaned = text.trim();
    const words = cleaned ? cleaned.split(/\s+/).map((w) => w.replace(/[^a-zA-Z0-9'-]/g, '')) : [];
    const wordCount = words.filter(Boolean).length;
    const sentences = cleaned
      ? cleaned.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length >= 2)
      : [];
    const sentenceCount = Math.max(1, sentences.length);
    const avgWordsPerSentence = wordCount / sentenceCount;

    const fillersFound: string[] = [];
    for (const w of words) {
      const low = w.toLowerCase();
      if (FILLER_WORDS.has(low) && !fillersFound.includes(low)) fillersFound.push(low);
    }

    const passiveMatches = cleaned.match(PASSIVE_REGEX) || [];
    const exclamations = (cleaned.match(/!/g) || []).length;
    const questions = (cleaned.match(/\?/g) || []).length;
    const upperChars = (cleaned.match(/[A-Z]/g) || []).length;
    const letterChars = Math.max(1, (cleaned.match(/[A-Za-z]/g) || []).length);
    const upperRatio = upperChars / letterChars;

    // Simple syllable estimate for Flesch Reading Ease
    const syllables = words.reduce((acc, raw) => {
      const w = raw.toLowerCase().replace(/[^a-z]/g, '');
      if (w.length <= 3) return acc + (w ? 1 : 0);
      const groups = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').match(/[aeiouy]{1,2}/g);
      return acc + Math.max(1, groups ? groups.length : 1);
    }, 0);

    const readingEase =
      wordCount > 0
        ? Math.max(
            0,
            Math.min(
              100,
              Math.round(206.835 - 1.015 * avgWordsPerSentence - 84.6 * (syllables / Math.max(1, wordCount)))
            )
          )
        : 0;

    const clarityScore = Math.max(
      15,
      Math.min(
        100,
        Math.round(readingEase * 0.55 + 45 - fillersFound.length * 4 - passiveMatches.length * 5)
      )
    );

    const intensityScore = Math.max(
      8,
      Math.min(100, Math.round(exclamations * 18 + questions * 10 + upperRatio * 90 + (wordCount > 25 ? 18 : 8)))
    );

    const tips: string[] = [];
    if (avgWordsPerSentence > 22) tips.push('Split long sentences (over 22 words) to boost clarity.');
    if (fillersFound.length > 0) tips.push(`Consider trimming filler words: ${fillersFound.slice(0, 4).join(', ')}.`);
    if (passiveMatches.length > 0) tips.push(`Detected ${passiveMatches.length} passive-voice phrase(s) — active verbs feel stronger.`);
    if (exclamations > 2) tips.push('High exclamation density may read as overly urgent in formal writing.');
    if (tips.length === 0 && wordCount > 0) tips.push('Crisp, balanced phrasing with strong readability.');

    return {
      wordCount,
      sentenceCount: sentences.length,
      sentences,
      readingEase,
      clarityScore,
      intensityScore,
      fillersFound,
      passiveMatches,
      tips,
    };
  }, [text]);

  function handleSpeak() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onNotify('Text-to-Speech is not supported in this browser.', 'error');
      return;
    }
    if (!text.trim()) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.trim());
    const chosen = voices.find((v) => v.name === voiceName);
    if (chosen) utter.voice = chosen;
    utter.rate = rate;
    utter.pitch = pitch;
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utter);
  }

  function handlePauseResume() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    } else {
      window.speechSynthesis.pause();
    }
  }

  function handleStopSpeech() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }

  async function runParagraphHeatmap() {
    setHeatError(null);
    const items = health.sentences.filter((s) => s.length >= 3).slice(0, 50);
    if (items.length === 0) {
      setHeatError('Enter at least one sentence to generate a heatmap.');
      return;
    }
    setHeatLoading(true);
    try {
      const res = await apiFetch<{ results: AnalysisRecord[] }>('/api/v1/analysis/bulk', {
        method: 'POST',
        body: JSON.stringify({
          items,
          saveToHistory: false,
          sourceLabel: 'Paragraph Heatmap',
        }),
      });
      setHeatResults(res.results);
      onNotify(`Mapped emotional flow across ${res.results.length} sentence(s).`, 'success');
    } catch (err) {
      setHeatError(err instanceof Error ? err.message : 'Unable to generate paragraph heatmap.');
    } finally {
      setHeatLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-[#171512] dark:text-[#F5F1E6] flex items-center gap-2.5">
          <span>🔊</span>
          <span>Speech, Clarity &amp; Heatmap Lab</span>
        </h1>
        <p className="text-sm text-[#5A5243] dark:text-[#B8AE96] mt-1">
          Listen to any passage read aloud (Text-to-Speech), audit readability &amp; passive voice, and visualize sentence-by-sentence emotional shifts across full paragraphs.
        </p>
      </div>

      {/* Main Editor */}
      <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-6 space-y-4 gold-surface">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          placeholder="Paste a paragraph, email draft, or speech script here..."
          className="w-full rounded-xl border border-[#E6DEC8] dark:border-[#2C271E] bg-[#FAF8F3] dark:bg-[#0B0A08] px-4 py-3.5 text-sm text-[#171512] dark:text-[#F5F1E6] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/35 focus:border-[#D4AF37]"
        />

        {/* Read Aloud / TTS Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-2 border-t gold-border">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9A7008] dark:text-[#E5C158]">
              <Volume2 className="w-4 h-4" />
              <span>Read Aloud</span>
            </div>
            <select
              aria-label="Speech voice"
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg bg-[#FAF8F3] dark:bg-[#181611] border gold-border text-[#171512] dark:text-[#F5F1E6] max-w-[200px]"
            >
              {voices.length === 0 ? (
                <option value="">System Default Voice</option>
              ) : (
                voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))
              )}
            </select>
            <label className="inline-flex items-center gap-2 text-xs text-[#5A5243] dark:text-[#C5B99E]">
              <span>Speed {rate.toFixed(1)}x</span>
              <input
                type="range"
                min="0.7"
                max="1.6"
                step="0.1"
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
                className="w-20 accent-[#D4AF37]"
              />
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-[#5A5243] dark:text-[#C5B99E]">
              <span>Pitch {pitch.toFixed(1)}</span>
              <input
                type="range"
                min="0.6"
                max="1.5"
                step="0.1"
                value={pitch}
                onChange={(e) => setPitch(Number(e.target.value))}
                className="w-20 accent-[#D4AF37]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSpeak}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl gold-btn"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {speaking ? 'Restart Audio' : 'Speak Text'}
            </button>
            <button
              type="button"
              disabled={!speaking}
              onClick={handlePauseResume}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-xl border gold-border text-[#5A5243] dark:text-[#D5C9A8] disabled:opacity-40"
            >
              <Pause className="w-3.5 h-3.5" />
              Pause
            </button>
            <button
              type="button"
              disabled={!speaking}
              onClick={handleStopSpeech}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-xl border gold-border text-[#5A5243] dark:text-[#D5C9A8] disabled:opacity-40"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Stop
            </button>
          </div>
        </div>
      </div>

      {/* Clarity & Health KPIs with 3D Tilt */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <TiltCard className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 gold-surface">
          <div className="text-xs text-[#7A705D] dark:text-[#A89E88]">Clarity Score</div>
          <div className="text-3xl font-display font-bold tabular-nums gold-text mt-1">
            {health.clarityScore}<span className="text-sm text-[#7A705D]">/100</span>
          </div>
          <div className="h-1.5 mt-3 rounded-full bg-[#EFE9DA] dark:bg-[#242018] overflow-hidden">
            <div className="h-full bg-gradient-to-r from-[#B8860B] to-[#F4DC8B]" style={{ width: `${health.clarityScore}%` }} />
          </div>
        </TiltCard>
        <TiltCard className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 gold-surface">
          <div className="text-xs text-[#7A705D] dark:text-[#A89E88]">Reading Ease (Flesch)</div>
          <div className="text-3xl font-display font-bold tabular-nums text-[#171512] dark:text-[#F5F1E6] mt-1">
            {health.readingEase}
          </div>
          <div className="text-xs text-[#7A705D] dark:text-[#9C927C] mt-2">
            {health.readingEase >= 65 ? 'Easy to read' : health.readingEase >= 45 ? 'Standard level' : 'Dense / formal'}
          </div>
        </TiltCard>
        <TiltCard className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 gold-surface">
          <div className="text-xs text-[#7A705D] dark:text-[#A89E88]">Emotional Intensity</div>
          <div className="text-3xl font-display font-bold tabular-nums text-[#171512] dark:text-[#F5F1E6] mt-1">
            {health.intensityScore}%
          </div>
          <div className="h-1.5 mt-3 rounded-full bg-[#EFE9DA] dark:bg-[#242018] overflow-hidden">
            <div className="h-full bg-gradient-to-r from-[#D4AF37] to-[#E11D48]" style={{ width: `${health.intensityScore}%` }} />
          </div>
        </TiltCard>
        <TiltCard className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 gold-surface">
          <div className="text-xs text-[#7A705D] dark:text-[#A89E88]">Structure Check</div>
          <div className="text-xl font-display font-bold text-[#171512] dark:text-[#F5F1E6] mt-1">
            {health.sentenceCount} sentences · {health.wordCount} words
          </div>
          <div className="text-xs text-[#7A705D] dark:text-[#9C927C] mt-2">
            {health.fillersFound.length} filler · {health.passiveMatches.length} passive
          </div>
        </TiltCard>
      </div>

      {/* Style Tips */}
      <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-5 space-y-2">
        <div className="text-xs font-display font-semibold uppercase tracking-wider text-[#9A7008] dark:text-[#E5C158]">
          Deterministic Style Diagnostics
        </div>
        <ul className="space-y-1.5 text-sm text-[#3E382D] dark:text-[#DFD7C2] list-disc list-inside">
          {health.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </div>

      {/* Paragraph Emotion Heatmap */}
      <div className="bg-white dark:bg-[#11100D] border gold-border rounded-2xl p-6 space-y-5 gold-surface">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-display font-bold text-[#171512] dark:text-[#F5F1E6] flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#D4AF37]" />
              <span>Sentence-by-Sentence Emotional Heatmap</span>
            </h2>
            <p className="text-xs text-[#5A5243] dark:text-[#A89E88] mt-0.5">
              Scores every sentence in your paragraph with our live ML classifier to reveal emotional peaks &amp; dips.
            </p>
          </div>
          <button
            type="button"
            disabled={heatLoading}
            onClick={runParagraphHeatmap}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs rounded-xl gold-btn disabled:opacity-60 shrink-0 self-start sm:self-auto"
          >
            {heatLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {heatLoading ? 'Scoring...' : 'Generate Paragraph Heatmap'}
          </button>
        </div>

        {heatError && <p className="text-xs text-rose-600 dark:text-rose-400">{heatError}</p>}

        {heatResults && heatResults.length > 0 && (
          <div className="space-y-5">
            <ChartCanvas
              type="line"
              height={190}
              ariaLabel="Sentence-by-sentence emotional flow chart"
              data={{
                labels: heatResults.map((_, i) => `S${i + 1}`),
                datasets: [
                  {
                    label: 'Polarity (+1 Positive, 0 Neutral, -1 Negative)',
                    data: heatResults.map((r) =>
                      r.sentiment === 'Positive' ? 1 : r.sentiment === 'Negative' ? -1 : 0
                    ),
                    borderColor: '#D4AF37',
                    backgroundColor: 'rgba(212, 175, 55, 0.16)',
                    fill: true,
                    tension: 0.35,
                    pointRadius: 5,
                    pointBackgroundColor: heatResults.map((r) => moodChartColor(r.mood)),
                  },
                ],
              }}
              options={{
                plugins: { legend: { display: false } },
                scales: { y: { min: -1.3, max: 1.3 } },
              }}
            />

            <div className="grid grid-cols-1 gap-3">
              {heatResults.map((r, i) => {
                const borderColor =
                  r.sentiment === 'Positive'
                    ? 'border-l-emerald-500'
                    : r.sentiment === 'Negative'
                      ? 'border-l-rose-500'
                      : 'border-l-[#D4AF37]';
                return (
                  <div
                    key={`${i}-${r.id}`}
                    className={`p-4 rounded-xl bg-[#FAF8F3] dark:bg-[#0B0A08] border gold-border border-l-4 ${borderColor} flex flex-col sm:flex-row sm:items-center justify-between gap-3 card-3d-hover`}
                  >
                    <div className="min-w-0">
                      <span className="text-[11px] font-mono font-semibold text-[#9A7008] dark:text-[#E5C158] mr-2">
                        S{i + 1}
                      </span>
                      <span className="text-sm text-[#171512] dark:text-[#F2ECE0]">{r.text}</span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-xs">
                      <span className={`font-semibold ${moodTextClass(r.mood)}`}>
                        {moodEmoji(r.mood)} {r.mood}
                      </span>
                      <span className="text-[#7A705D] dark:text-[#9C927C]">
                        {sentimentEmoji(r.sentiment)} {formatPct(r.moodConfidence)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSendTextToAnalyzer(r.text)}
                        className="p-1.5 rounded-lg border gold-border text-[#9A7008] dark:text-[#E5C158] hover:bg-[#D4AF37]/10"
                        title="Open in Text Analyzer"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
