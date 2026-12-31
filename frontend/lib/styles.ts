export function moodTextClass(mood: string): string {
  switch (mood) {
    case 'Happy':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'Excited':
      return 'text-[#9A7008] dark:text-[#E5C158]';
    case 'Sad':
      return 'text-sky-700 dark:text-sky-400';
    case 'Angry':
      return 'text-rose-700 dark:text-rose-400';
    case 'Fearful':
      return 'text-amber-700 dark:text-amber-400';
    default:
      return 'text-stone-700 dark:text-stone-300';
  }
}

export function sentimentTextClass(sentiment: string): string {
  switch (sentiment) {
    case 'Positive':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'Negative':
      return 'text-rose-700 dark:text-rose-400';
    default:
      return 'text-[#7A705D] dark:text-[#B8AE96]';
  }
}

export function moodChartColor(mood: string): string {
  switch (mood) {
    case 'Happy':
      return '#10B981';
    case 'Excited':
      return '#D4AF37';
    case 'Sad':
      return '#38BDF8';
    case 'Angry':
      return '#E11D48';
    case 'Fearful':
      return '#F59E0B';
    default:
      return '#A8A29E';
  }
}

export function formatPct(val: number): string {
  return `${(val * 100).toFixed(1)}%`;
}

export function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function moodEmoji(mood: string): string {
  switch (mood) {
    case 'Happy':
      return '😊';
    case 'Excited':
      return '🤩';
    case 'Sad':
      return '😢';
    case 'Angry':
      return '😠';
    case 'Fearful':
      return '😨';
    default:
      return '😐';
  }
}

export function sentimentEmoji(sentiment: string): string {
  switch (sentiment) {
    case 'Positive':
      return '✨';
    case 'Negative':
      return '🌧️';
    default:
      return '⚖️';
  }
}

export function emotionEmoji(emotion: string): string {
  switch (emotion) {
    case 'Joy':
      return '😄';
    case 'Sadness':
      return '😔';
    case 'Anger':
      return '🔥';
    case 'Fear':
      return '😰';
    case 'Surprise':
      return '😮';
    case 'Disgust':
      return '😒';
    default:
      return '🧘';
  }
}

export function intentEmoji(intent: string): string {
  switch (intent) {
    case 'Question':
      return '❓';
    case 'Request':
      return '🙏';
    case 'Complaint':
      return '⚠️';
    case 'Appreciation':
      return '💛';
    case 'Suggestion':
      return '💡';
    case 'Command':
      return '👉';
    case 'Feedback':
      return '📝';
    default:
      return '💬';
  }
}

export function moodSurfaceClass(mood: string): string {
  switch (mood) {
    case 'Happy':
      return 'from-emerald-500/10 via-transparent to-transparent dark:from-emerald-500/14';
    case 'Excited':
      return 'from-[#D4AF37]/16 via-transparent to-transparent dark:from-[#D4AF37]/20';
    case 'Sad':
      return 'from-sky-500/10 via-transparent to-transparent dark:from-sky-500/14';
    case 'Angry':
      return 'from-rose-500/10 via-transparent to-transparent dark:from-rose-500/14';
    case 'Fearful':
      return 'from-amber-500/10 via-transparent to-transparent dark:from-amber-500/14';
    default:
      return 'from-stone-500/8 via-transparent to-transparent dark:from-stone-500/10';
  }
}

export const SAMPLE_SENTENCES: { label: string; text: string }[] = [
  {
    label: '💛 Appreciation',
    text: 'Thank you so much for resolving our migration smoothly — the entire engineering team feels relieved and genuinely grateful.',
  },
  {
    label: '😠 Complaint',
    text: 'They billed our company account twice and refused to respond to three urgent escalation emails this week!',
  },
  {
    label: '🤩 Excited',
    text: 'We just passed every benchmark and our prototype won first place at the national symposium!',
  },
  {
    label: '😨 Concern',
    text: 'What if the backup server fails during peak traffic hours before the security patch is deployed?',
  },
  {
    label: '😢 Disappointment',
    text: 'It hurts to see months of careful research shelved without anyone reading the final findings.',
  },
  {
    label: '⚖️ Neutral',
    text: 'Please send the finalized quarterly CSV spreadsheet before Thursday at four in the afternoon.',
  },
];
