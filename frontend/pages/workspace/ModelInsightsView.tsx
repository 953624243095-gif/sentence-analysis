import { useEffect, useState, type FormEvent } from 'react';
import { Check, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  EMOTION_LABELS,
  INTENT_LABELS,
  MOOD_LABELS,
  SENTIMENT_LABELS,
  type EmotionLabel,
  type IntentLabel,
  type ModelVersionRecord,
  type MoodLabel,
  type SentimentLabel,
  type TrainingExample,
} from '../../../shared/types';
import { apiFetch } from '../../lib/api';
import { formatDateTime, formatPct, moodEmoji, moodTextClass } from '../../lib/styles';

type TaskKey = 'mood' | 'sentiment' | 'emotion' | 'intent';
type TabKey = 'evaluation' | 'weights' | 'dataset' | 'versions';

export function ModelInsightsView({
  onNotify,
}: {
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [activeModel, setActiveModel] = useState<ModelVersionRecord | null>(null);
  const [registry, setRegistry] = useState<ModelVersionRecord[]>([]);
  const [dataset, setDataset] = useState<TrainingExample[]>([]);
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);
  const [tab, setTab] = useState<TabKey>('evaluation');
  const [task, setTask] = useState<TaskKey>('mood');
  const [datasetFilter, setDatasetFilter] = useState<'all' | 'review_queue' | 'user_custom' | 'curated_baseline'>('review_queue');
  const [error, setError] = useState<string | null>(null);

  // Add new labeled sentence form
  const [newText, setNewText] = useState('');
  const [newMood, setNewMood] = useState<MoodLabel>('Happy');
  const [newSentiment, setNewSentiment] = useState<SentimentLabel>('Positive');
  const [newEmotion, setNewEmotion] = useState<EmotionLabel>('Joy');
  const [newIntent, setNewIntent] = useState<IntentLabel>('Statement');
  const [adding, setAdding] = useState(false);

  const loadAll = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      apiFetch<{ active: ModelVersionRecord; registry: ModelVersionRecord[] }>('/api/v1/models/active'),
      apiFetch<TrainingExample[]>('/api/v1/models/dataset'),
    ])
      .then(([m, d]) => {
        setActiveModel(m.active);
        setRegistry(m.registry);
        setDataset(d);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load model insights.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAll();
  }, []);

  async function handleRetrain() {
    setRetraining(true);
    try {
      const res = await apiFetch<{ active: ModelVersionRecord; registry: ModelVersionRecord[] }>(
        '/api/v1/models/retrain',
        {
          method: 'POST',
          body: JSON.stringify({ notes: `Retrained on ${dataset.length} labeled sentences` }),
        }
      );
      setActiveModel(res.active);
      setRegistry(res.registry);
      onNotify(
        `Trained ${res.active.version} (${formatPct(res.active.metrics.mood.accuracy)} hold-out mood accuracy).`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Retraining failed.', 'error');
    } finally {
      setRetraining(false);
    }
  }

  async function handleAddExample(e: FormEvent) {
    e.preventDefault();
    if (newText.trim().length < 6) {
      onNotify('Enter at least 6 characters for the training sentence.', 'error');
      return;
    }
    setAdding(true);
    try {
      const added = await apiFetch<TrainingExample>('/api/v1/models/dataset', {
        method: 'POST',
        body: JSON.stringify({
          text: newText.trim(),
          mood: newMood,
          sentiment: newSentiment,
          emotion: newEmotion,
          intent: newIntent,
          source: 'user_custom',
          reviewed: true,
        }),
      });
      setDataset((prev) => [added, ...prev]);
      setNewText('');
      onNotify('Added labeled example. Retrain to include it in the active model.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add example.', 'error');
    } finally {
      setAdding(false);
    }
  }

  async function handleMarkReviewed(item: TrainingExample) {
    try {
      const updated = await apiFetch<TrainingExample>(`/api/v1/models/dataset/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ reviewed: !item.reviewed }),
      });
      setDataset((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  }

  async function handleDeleteExample(id: string) {
    try {
      await apiFetch(`/api/v1/models/dataset/${id}`, { method: 'DELETE' });
      setDataset((prev) => prev.filter((d) => d.id !== id));
      onNotify('Example removed from corpus.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  }

  if (loading || !activeModel) {
    return (
      <div className="space-y-4">
        <div className="h-28 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
        <div className="h-80 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-8 text-sm text-red-700 dark:text-red-400">
        {error}
      </div>
    );
  }

  const report = activeModel.metrics[task];
  const maxCell = Math.max(1, ...report.confusionMatrix.flat());
  const filteredDataset =
    datasetFilter === 'all' ? dataset : dataset.filter((d) => d.source === datasetFilter);
  const reviewCount = dataset.filter((d) => d.source === 'review_queue').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            Model Insights
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {activeModel.version} · {activeModel.algorithm}
          </p>
        </div>
        <button
          type="button"
          disabled={retraining}
          onClick={handleRetrain}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold gold-btn disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          {retraining ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          {retraining ? 'Training model...' : `Retrain on ${dataset.length} examples`}
        </button>
      </div>

      {/* Key Model Facts Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Mood Hold-Out Accuracy</div>
          <div className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
            {formatPct(activeModel.metrics.mood.accuracy)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Test split n={activeModel.metrics.mood.testSize}
          </div>
        </div>
        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Macro F1 (Mood)</div>
          <div className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
            {formatPct(activeModel.metrics.mood.macroF1)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Weighted {formatPct(activeModel.metrics.mood.weightedF1)}
          </div>
        </div>
        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Sentiment Accuracy</div>
          <div className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
            {formatPct(activeModel.metrics.sentiment.accuracy)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Intent acc {formatPct(activeModel.metrics.intent.accuracy)}
          </div>
        </div>
        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Vocabulary Features</div>
          <div className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
            {activeModel.vocabularySize}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Unigrams + bigrams
          </div>
        </div>
      </div>

      {/* Section tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
        {(
          [
            ['evaluation', 'Evaluation & Confusion Matrix'],
            ['weights', 'Learned Feature Weights'],
            ['dataset', `Dataset & Review Queue (${reviewCount})`],
            ['versions', `Version Registry (${registry.length})`],
          ] as [TabKey, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === id
                ? 'bg-white dark:bg-[#11100D] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: Evaluation & Confusion Matrix */}
      {tab === 'evaluation' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {(['mood', 'sentiment', 'emotion', 'intent'] as TaskKey[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTask(t)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize border transition-colors ${
                    task === t
                      ? 'border-[#D4AF37] gold-btn'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11100D] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Deterministic 80/20 stratified hold-out split (seed=42) · Train n={report.trainSize} · Test n={report.testSize}
            </span>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Per-class table */}
            <div className="xl:col-span-5 bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6 overflow-x-auto">
              <h2 className="text-sm font-display font-semibold mb-4 capitalize">
                {task} Classification Report
              </h2>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E6DEC8] dark:border-[#2A251B] text-slate-500 dark:text-slate-400">
                    <th className="text-left font-medium pb-2">Class</th>
                    <th className="text-right font-medium pb-2">Precision</th>
                    <th className="text-right font-medium pb-2">Recall</th>
                    <th className="text-right font-medium pb-2">F1</th>
                    <th className="text-right font-medium pb-2">Support</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {report.perClass.map((row) => (
                    <tr key={row.label}>
                      <td className="py-2 font-medium text-slate-900 dark:text-slate-100">{row.label}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{formatPct(row.precision)}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{formatPct(row.recall)}</td>
                      <td className="py-2 text-right font-mono tabular-nums font-semibold">{formatPct(row.f1)}</td>
                      <td className="py-2 text-right font-mono tabular-nums text-slate-500">{row.support}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-slate-200 dark:border-slate-700 font-semibold">
                    <td className="pt-2.5">Macro Avg</td>
                    <td className="pt-2.5 text-right font-mono tabular-nums">{formatPct(report.macroPrecision)}</td>
                    <td className="pt-2.5 text-right font-mono tabular-nums">{formatPct(report.macroRecall)}</td>
                    <td className="pt-2.5 text-right font-mono tabular-nums">{formatPct(report.macroF1)}</td>
                    <td className="pt-2.5 text-right font-mono tabular-nums">{report.testSize}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Confusion Matrix */}
            <div className="xl:col-span-7 bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6 overflow-x-auto">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-display font-semibold capitalize">
                  {task} Confusion Matrix
                </h2>
                <span className="text-xs text-slate-500">Rows: Actual · Cols: Predicted</span>
              </div>
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr>
                    <th className="p-2 text-left text-slate-400 font-normal">Actual \ Pred</th>
                    {report.labels.map((lbl) => (
                      <th key={lbl} className="p-2 text-center font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {lbl.slice(0, 6)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.confusionMatrix.map((row, rIdx) => (
                    <tr key={report.labels[rIdx]}>
                      <td className="p-2 font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {report.labels[rIdx]}
                      </td>
                      {row.map((val, cIdx) => {
                        const intensity = val / maxCell;
                        const isDiag = rIdx === cIdx;
                        return (
                          <td
                            key={cIdx}
                            className="p-2.5 text-center font-mono tabular-nums border border-slate-100 dark:border-slate-800/80"
                            style={{
                              backgroundColor:
                                val === 0
                                  ? 'transparent'
                                  : isDiag
                                    ? `rgba(212, 175, 55, ${0.12 + intensity * 0.65})`
                                    : `rgba(185, 28, 28, ${0.08 + intensity * 0.45})`,
                              color: intensity > 0.55 && isDiag ? '#FFFFFF' : undefined,
                            }}
                          >
                            {val}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Note on evaluation integrity: this corpus (~{activeModel.datasetSize} examples) demonstrates real end-to-end training and generalization behavior, not commercial production-grade accuracy on arbitrary dialects. Expand the dataset with domain examples before deploying to high-stakes workloads.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Learned Feature Weights */}
      {tab === 'weights' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {MOOD_LABELS.map((m) => (
            <div
              key={m}
              className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-5"
            >
              <h3 className={`text-sm font-display font-bold mb-3 flex items-center gap-1.5 ${moodTextClass(m)}`}>
                <span aria-hidden="true">{moodEmoji(m)}</span>
                <span>{m} — Top Positive Weights</span>
              </h3>
              <table className="w-full text-xs">
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {(activeModel.topFeaturesByMood[m] || []).slice(0, 10).map((feat) => (
                    <tr key={feat.term}>
                      <td className="py-1.5 text-slate-800 dark:text-slate-200 font-medium">{feat.term}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        +{feat.weight.toFixed(3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {/* Tab 3: Training Corpus & 18-Sentence Review Queue */}
      {tab === 'dataset' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Add Custom Labeled Sentence
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Add your own written examples to the training pool, then click Retrain above.
              </p>
            </div>
            <form onSubmit={handleAddExample} className="space-y-3">
              <input
                type="text"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder="Write a new labeled sentence..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] px-3.5 py-2.5 text-sm"
              />
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <select value={newMood} onChange={(e) => setNewMood(e.target.value as MoodLabel)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0A08] px-2.5 py-2 text-xs">
                  {MOOD_LABELS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <select value={newSentiment} onChange={(e) => setNewSentiment(e.target.value as SentimentLabel)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0A08] px-2.5 py-2 text-xs">
                  {SENTIMENT_LABELS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <select value={newEmotion} onChange={(e) => setNewEmotion(e.target.value as EmotionLabel)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0A08] px-2.5 py-2 text-xs">
                  {EMOTION_LABELS.map((em) => <option key={em} value={em}>{em}</option>)}
                </select>
                <select value={newIntent} onChange={(e) => setNewIntent(e.target.value as IntentLabel)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0A08] px-2.5 py-2 text-xs">
                  {INTENT_LABELS.map((i) => <option key={i} value={i}>{i}</option>)}
                </select>
                <button
                  type="submit"
                  disabled={adding}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg gold-btn text-xs font-semibold py-2 px-3 disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </form>
          </div>

          <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E6DEC8] dark:border-[#2A251B] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-display font-semibold">Corpus Browser</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  The 18 review-queue rows are generated suggestions awaiting your personal verification (not labeled as student-written).
                </p>
              </div>
              <select
                value={datasetFilter}
                onChange={(e) => setDatasetFilter(e.target.value as typeof datasetFilter)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-[#FAF8F3] dark:bg-[#0B0A08] px-3 py-1.5 text-xs"
              >
                <option value="review_queue">Review queue ({reviewCount})</option>
                <option value="user_custom">User custom</option>
                <option value="curated_baseline">Curated baseline</option>
                <option value="all">All ({dataset.length})</option>
              </select>
            </div>
            <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-white dark:bg-[#11100D] border-b border-[#E6DEC8] dark:border-[#2A251B] text-slate-500">
                  <tr>
                    <th className="text-left font-medium px-5 py-2.5">Sentence</th>
                    <th className="text-left font-medium px-3 py-2.5">Mood</th>
                    <th className="text-left font-medium px-3 py-2.5">Sentiment</th>
                    <th className="text-left font-medium px-3 py-2.5">Intent</th>
                    <th className="text-left font-medium px-3 py-2.5">Source</th>
                    <th className="text-right font-medium px-5 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {filteredDataset.map((row) => (
                    <tr key={row.id}>
                      <td className="px-5 py-2.5 max-w-md text-slate-800 dark:text-slate-200">{row.text}</td>
                      <td className={`px-3 py-2.5 font-medium whitespace-nowrap ${moodTextClass(row.mood)}`}>
                        <span className="mr-1" aria-hidden="true">{moodEmoji(row.mood)}</span>
                        {row.mood}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400 whitespace-nowrap">{row.sentiment}</td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400 whitespace-nowrap">{row.intent}</td>
                      <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">
                        {row.source === 'review_queue'
                          ? row.reviewed
                            ? 'Review queue · Verified'
                            : 'Review queue · Pending'
                          : row.source === 'user_custom'
                            ? 'Custom'
                            : 'Baseline'}
                      </td>
                      <td className="px-5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleMarkReviewed(row)}
                            title={row.reviewed ? 'Mark unreviewed' : 'Approve & mark verified'}
                            className={`p-1 rounded ${
                              row.reviewed
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-400 hover:text-emerald-700'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExample(row.id)}
                            title="Remove example"
                            className="p-1 rounded text-slate-400 hover:text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Version Registry */}
      {tab === 'versions' && (
        <div className="bg-white dark:bg-[#11100D] border border-[#E6DEC8] dark:border-[#2A251B] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E6DEC8] dark:border-[#2A251B] text-xs text-slate-500">
                  <th className="text-left font-medium px-5 py-3">Version</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-4 py-3">Corpus</th>
                  <th className="text-right font-medium px-4 py-3">Vocab</th>
                  <th className="text-right font-medium px-4 py-3">Mood Acc</th>
                  <th className="text-right font-medium px-4 py-3">Macro F1</th>
                  <th className="text-left font-medium px-4 py-3">Notes</th>
                  <th className="text-right font-medium px-5 py-3">Trained</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {registry.map((v) => (
                  <tr key={v.version}>
                    <td className="px-5 py-3 font-mono font-medium text-slate-900 dark:text-white">{v.version}</td>
                    <td className="px-4 py-3 text-xs">{v.active ? 'Active' : 'Archived'}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{v.datasetSize}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{v.vocabularySize}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatPct(v.metrics.mood.accuracy)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatPct(v.metrics.mood.macroF1)}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">{v.notes}</td>
                    <td className="px-5 py-3 text-right text-xs font-mono text-slate-500 whitespace-nowrap">{formatDateTime(v.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
