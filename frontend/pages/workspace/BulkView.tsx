import { useState, type ChangeEvent, type DragEvent } from 'react';
import { Download, Loader2, Upload } from 'lucide-react';
import type { AnalysisRecord } from '../../../shared/types';
import { apiFetch, downloadAnalysesCsv } from '../../lib/api';
import {
  formatPct,
  intentEmoji,
  moodChartColor,
  moodEmoji,
  moodTextClass,
  sentimentEmoji,
  sentimentTextClass,
} from '../../lib/styles';
import { ChartCanvas } from '../../components/ChartCanvas';

interface BulkResponse {
  count: number;
  avgConfidence: number;
  moodCounts: Record<string, number>;
  sentimentCounts: Record<string, number>;
  results: AnalysisRecord[];
}

function parseCsvRows(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    const next = content[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
        row.push(field.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        field = '';
        if (ch === '\r') i++;
      } else if (ch === '\r') {
        row.push(field.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

const DEFAULT_BATCH_SAMPLE = [
  'Thank you for resolving our invoice discrepancy so quickly!',
  'The delivery arrived damaged and nobody responded to my ticket.',
  'I am excited to present our finished machine learning dashboard tomorrow.',
  'What if the database migration fails during peak hours tonight?',
  'Please send the updated CSV file before Friday afternoon.',
  'It was heartbreaking to see the neighborhood bookstore close permanently.',
].join('\n');

export function BulkView({
  onSaved,
  onNotify,
}: {
  onSaved: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [rawText, setRawText] = useState(DEFAULT_BATCH_SAMPLE);
  const [csvHeaders, setCsvHeaders] = useState<string[] | null>(null);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [selectedCol, setSelectedCol] = useState(0);
  const [fileName, setFileName] = useState<string | null>(null);
  const [saveToHistory, setSaveToHistory] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<BulkResponse | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFile = (file: File) => {
    setError(null);
    if (file.size > 1_000_000) {
      setError('File size must be under 1 MB.');
      return;
    }
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.txt')) {
      setError('Only .csv and .txt files are supported.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setFileName(file.name);
      if (lower.endsWith('.csv')) {
        const parsed = parseCsvRows(content);
        if (parsed.length < 2) {
          setError('CSV file appears empty or missing data rows.');
          return;
        }
        setCsvHeaders(parsed[0]);
        setCsvRows(parsed.slice(1, 101));
        setSelectedCol(0);
        setRawText(
          parsed
            .slice(1, 101)
            .map((r) => r[0] || '')
            .filter(Boolean)
            .join('\n')
        );
      } else {
        setCsvHeaders(null);
        setCsvRows([]);
        setRawText(
          content
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(0, 100)
            .join('\n')
        );
      }
      onNotify(`Loaded ${file.name}.`, 'info');
    };
    reader.readAsText(file);
  };

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const handleColChange = (idx: number) => {
    setSelectedCol(idx);
    setRawText(
      csvRows
        .map((r) => r[idx] || '')
        .filter(Boolean)
        .join('\n')
    );
  };

  const items = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2)
    .slice(0, 100);

  async function handleProcess() {
    setError(null);
    if (items.length === 0) {
      setError('Add at least one sentence (one per line) or upload a CSV/TXT file.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<BulkResponse>('/api/v1/analysis/bulk', {
        method: 'POST',
        body: JSON.stringify({
          items,
          saveToHistory,
          sourceLabel: fileName ? `Bulk: ${fileName.slice(0, 40)}` : 'Bulk Batch',
        }),
      });
      setResponse(res);
      if (saveToHistory) onSaved();
      onNotify(`Processed ${res.count} sentences.`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk processing failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          Bulk Analysis
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Upload a CSV or TXT file (up to 100 sentences per batch) or paste lines below to classify with the ML engine.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Drop zone */}
        <div className="lg:col-span-4 space-y-4">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
              dragging
                ? 'border-[#D4AF37] bg-[#D4AF37]/5 dark:border-[#D4AF37]'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11100D]'
            }`}
          >
            <Upload className="w-6 h-6 text-slate-400 mx-auto mb-2.5" />
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Drop CSV or TXT file here
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Max 1 MB · First 100 rows processed
            </p>
            <label className="mt-4 inline-block px-4 py-2 text-xs font-semibold gold-btn rounded-lg cursor-pointer transition-colors">
              Choose file
              <input
                type="file"
                accept=".csv,.txt"
                onChange={onFileChange}
                className="sr-only"
              />
            </label>
            {fileName && (
              <div className="mt-3 text-xs font-mono text-slate-600 dark:text-slate-300 truncate">
                {fileName}
              </div>
            )}
          </div>

          {csvHeaders && (
            <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-4 space-y-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Select CSV text column
              </label>
              <select
                value={selectedCol}
                onChange={(e) => handleColChange(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0A08] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {csvHeaders.map((h, i) => (
                  <option key={`${h}-${i}`} value={i}>
                    {h || `Column ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Batch textarea */}
        <div className="lg:col-span-8 bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Sentences (one per line)</span>
            <span className="font-mono tabular-nums">{items.length} / 100 ready</span>
          </div>
          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={8}
            placeholder="Paste one sentence per line..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] p-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/30 focus:border-[#D4AF37]"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={saveToHistory}
                onChange={(e) => setSaveToHistory(e.target.checked)}
                className="rounded border-slate-300 text-[#9A7008]"
              />
              Save batch rows into my account history
            </label>
            <button
              type="button"
              disabled={loading}
              onClick={handleProcess}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold gold-btn disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Processing batch...' : `Analyze ${items.length} sentence${items.length === 1 ? '' : 's'}`}
            </button>
          </div>
          {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}
        </div>
      </div>

      {/* Results */}
      {response && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5 flex flex-col justify-between">
              <div className="space-y-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Rows Processed</div>
                  <div className="text-3xl font-display font-bold tabular-nums mt-1">{response.count}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Average Confidence</div>
                  <div className="text-2xl font-display font-bold font-mono tabular-nums mt-1">
                    {formatPct(response.avgConfidence)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  downloadAnalysesCsv(response.results, 'bulk-sentence-analysis.csv');
                  onNotify('Bulk CSV report exported.', 'success');
                }}
                className="mt-6 inline-flex items-center justify-center gap-2 w-full py-2.5 text-xs font-semibold text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV report
              </button>
            </div>
            <div className="lg:col-span-2 bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5">
              <h2 className="text-sm font-display font-semibold mb-3">Batch Mood Breakdown</h2>
              <ChartCanvas
                type="bar"
                height={200}
                ariaLabel="Bulk batch mood breakdown"
                data={{
                  labels: Object.keys(response.moodCounts),
                  datasets: [
                    {
                      label: 'Count',
                      data: Object.values(response.moodCounts),
                      backgroundColor: Object.keys(response.moodCounts).map(moodChartColor),
                      borderRadius: 6,
                    },
                  ],
                }}
                options={{ plugins: { legend: { display: false } } }}
              />
            </div>
          </div>

          <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E6DEC8] dark:border-[#2A251B] text-xs text-slate-500 dark:text-slate-400">
                    <th className="text-left font-medium px-4 py-3">#</th>
                    <th className="text-left font-medium px-4 py-3">Sentence</th>
                    <th className="text-left font-medium px-4 py-3">Mood</th>
                    <th className="text-left font-medium px-4 py-3">Sentiment</th>
                    <th className="text-left font-medium px-4 py-3">Intent</th>
                    <th className="text-right font-medium px-4 py-3">Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {response.results.map((r, i) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5 text-xs font-mono tabular-nums text-slate-400">{i + 1}</td>
                      <td className="px-4 py-2.5 max-w-md truncate text-slate-800 dark:text-slate-200">{r.text}</td>
                      <td className={`px-4 py-2.5 font-medium whitespace-nowrap ${moodTextClass(r.mood)}`}>
                        <span className="mr-1.5" aria-hidden="true">{moodEmoji(r.mood)}</span>
                        {r.mood}
                      </td>
                      <td className={`px-4 py-2.5 whitespace-nowrap ${sentimentTextClass(r.sentiment)}`}>
                        <span className="mr-1.5" aria-hidden="true">{sentimentEmoji(r.sentiment)}</span>
                        {r.sentiment}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        <span className="mr-1.5" aria-hidden="true">{intentEmoji(r.intent)}</span>
                        {r.intent}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatPct(r.moodConfidence)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
