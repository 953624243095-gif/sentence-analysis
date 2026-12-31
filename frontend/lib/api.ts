import type { AnalysisRecord } from '../../shared/types';

// Keep auth token strictly in JS/React memory (never localStorage/sessionStorage).
let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }

  return data as T;
}

// Formula-injection safe CSV cell escaping
function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmedStart = str.replace(/^[\t\r\n ]+/, '');
  const safe = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadAnalysesCsv(records: AnalysisRecord[], filename = 'sentence-analysis-report.csv'): void {
  const headers = [
    'ID',
    'Created At',
    'Mode',
    'Sentence',
    'Mood',
    'Mood Confidence (%)',
    'Sentiment',
    'Sentiment Confidence (%)',
    'Emotion',
    'Intent',
    'Word Count',
    'Character Count',
    'Readability Grade',
    'Keywords',
    'Model Version',
  ];

  const rows = records.map((r) => [
    r.id,
    r.createdAt,
    r.mode,
    r.text,
    r.mood,
    (r.moodConfidence * 100).toFixed(1),
    r.sentiment,
    (r.sentimentConfidence * 100).toFixed(1),
    r.emotion,
    r.intent,
    r.statistics.wordCount,
    r.statistics.characterCount,
    r.statistics.readabilityGrade,
    r.keywords.map((k) => k.term).join('; '),
    r.modelVersion,
  ]);

  const csv = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadJsonFile(payload: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
