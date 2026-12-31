import { useEffect, useRef, useState } from 'react';
import type { AnalysisPrediction } from '../../shared/types';
import { apiFetch } from '../lib/api';
import {
  emotionEmoji,
  formatPct,
  intentEmoji,
  moodEmoji,
  moodTextClass,
  sentimentEmoji,
  sentimentTextClass,
} from '../lib/styles';

interface LiveMoodEmojiProps {
  text: string;
  compact?: boolean;
  onPrediction?: (prediction: AnalysisPrediction | null) => void;
}

function moodGlowStyle(mood: string): string {
  switch (mood) {
    case 'Happy':
      return 'rgba(16, 185, 129, 0.38)';
    case 'Excited':
      return 'rgba(212, 175, 55, 0.48)';
    case 'Sad':
      return 'rgba(56, 189, 248, 0.38)';
    case 'Angry':
      return 'rgba(225, 29, 72, 0.42)';
    case 'Fearful':
      return 'rgba(245, 158, 11, 0.40)';
    default:
      return 'rgba(212, 175, 55, 0.22)';
  }
}

export function LiveMoodEmoji({ text, compact = false, onPrediction }: LiveMoodEmojiProps) {
  const [live, setLive] = useState<AnalysisPrediction | null>(null);
  const [checking, setChecking] = useState(false);
  const onPredictionRef = useRef(onPrediction);
  onPredictionRef.current = onPrediction;

  const trimmed = text.trim();

  useEffect(() => {
    if (trimmed.length < 3) {
      setLive(null);
      setChecking(false);
      onPredictionRef.current?.(null);
      return;
    }

    let cancelled = false;
    setChecking(true);

    const timer = setTimeout(() => {
      apiFetch<AnalysisPrediction>('/api/v1/public/analyze', {
        method: 'POST',
        body: JSON.stringify({ text: trimmed.slice(0, 1200) }),
      })
        .then((pred) => {
          if (!cancelled) {
            setLive(pred);
            onPredictionRef.current?.(pred);
          }
        })
        .catch(() => {
          // Keep last valid prediction silently on transient network abort
        })
        .finally(() => {
          if (!cancelled) setChecking(false);
        });
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmed]);

  const activeMood = live?.mood || 'Neutral';
  const activeEmoji = trimmed.length < 3 ? '💭' : moodEmoji(activeMood);
  const glow = trimmed.length < 3 ? 'rgba(212, 175, 55, 0.16)' : moodGlowStyle(activeMood);

  return (
    <div
      aria-live="polite"
      className={`flex items-center gap-3.5 rounded-2xl border gold-border bg-[#FAF8F3] dark:bg-[#0B0A08] ${
        compact ? 'px-3.5 py-2.5' : 'px-4 py-3'
      }`}
    >
      {/* Animated glowing 3D-feel emoji orb */}
      <div
        className={`relative shrink-0 rounded-2xl flex items-center justify-center border border-[#D4AF37]/40 bg-gradient-to-br from-white via-[#F7F1DF] to-[#EFE5C6] dark:from-[#1B1811] dark:via-[#12100C] dark:to-[#0C0A07] shadow-lg transition-all duration-300 ${
          compact ? 'w-12 h-12' : 'w-14 h-14'
        }`}
        style={{ boxShadow: `0 8px 24px -6px ${glow}, inset 0 1px 0 rgba(255,248,220,0.35)` }}
      >
        <span
          key={`${activeMood}-${activeEmoji}`}
          className={`animate-emoji-pop select-none ${compact ? 'text-2xl' : 'text-3xl'}`}
          role="img"
          aria-label={`Live detected mood: ${trimmed.length < 3 ? 'waiting' : activeMood}`}
        >
          {activeEmoji}
        </span>
      </div>

      {/* Live readout */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#9A7008] dark:text-[#E5C158]">
            {trimmed.length < 3
              ? 'Live Mood'
              : checking
                ? 'Updating live...'
                : 'Live Mood Reaction'}
          </span>
          {live && trimmed.length >= 3 && (
            <span className="text-[11px] font-mono tabular-nums font-semibold gold-text">
              {formatPct(live.moodConfidence)}
            </span>
          )}
        </div>

        {trimmed.length < 3 || !live ? (
          <p className="text-xs text-[#7A705D] dark:text-[#9C927C] mt-0.5 truncate">
            Start typing or speaking to watch the emoji react live…
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5 text-xs">
            <span className={`font-display font-bold ${moodTextClass(live.mood)}`}>
              {live.mood}
            </span>
            <span className="text-[#D4AF37]/40" aria-hidden="true">·</span>
            <span className={`font-medium ${sentimentTextClass(live.sentiment)}`}>
              {sentimentEmoji(live.sentiment)} {live.sentiment}
            </span>
            <span className="text-[#D4AF37]/40" aria-hidden="true">·</span>
            <span className="text-[#5A5243] dark:text-[#D5C9A8]">
              {emotionEmoji(live.emotion)} {live.emotion}
            </span>
            {!compact && (
              <>
                <span className="text-[#D4AF37]/40 hidden sm:inline" aria-hidden="true">·</span>
                <span className="text-[#7A705D] dark:text-[#B8AE96] hidden sm:inline">
                  {intentEmoji(live.intent)} {live.intent}
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
