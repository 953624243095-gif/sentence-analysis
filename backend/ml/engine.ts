import fs from 'node:fs';
import path from 'node:path';
import type {
  AnalysisPrediction,
  ClassMetrics,
  ClassProbability,
  EmotionLabel,
  IntentLabel,
  KeywordScore,
  ModelMetricsReport,
  ModelVersionRecord,
  MoodLabel,
  SentimentLabel,
  TextStatistics,
  TrainingExample,
} from '../../shared/types.ts';
import {
  EMOTION_LABELS,
  INTENT_LABELS,
  MOOD_LABELS,
  SENTIMENT_LABELS,
} from '../../shared/types.ts';

// Stopwords intentionally EXCLUDE negation words (not, no, never, barely, hardly, cannot)
// and interrogative cues (what, why, how, when, where, who, which, could, would, please)
// so both sentiment negation and intent classification preserve discriminative signal.
const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'while', 'as', 'at', 'by', 'for', 'with',
  'about', 'against', 'between', 'into', 'through', 'during', 'before', 'after', 'above',
  'below', 'to', 'from', 'up', 'down', 'in', 'out', 'on', 'off', 'over', 'under', 'again',
  'further', 'then', 'once', 'here', 'there', 'all', 'any', 'both', 'each', 'few', 'more',
  'most', 'other', 'some', 'such', 'only', 'own', 'same', 'so', 'than', 'too', 's', 't',
  'just', 'don', 'of', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'have',
  'has', 'had', 'do', 'does', 'did', 'it', 'its', 'that', 'this', 'these', 'those', 'i',
  'me', 'my', 'myself', 'we', 'our', 'ours', 'you', 'your', 'yours', 'he', 'him', 'his',
  'she', 'her', 'hers', 'they', 'them', 'their', 'theirs',
]);

const NEGATION_WORDS = new Set([
  'not', 'no', 'never', 'none', 'nothing', 'nobody', 'neither', 'nowhere', 'hardly',
  'barely', 'scarcely', 'cannot', 'cant', 'wont', 'dont', 'doesnt', 'didnt', 'isnt',
  'arent', 'wasnt', 'werent', 'shouldnt', 'wouldnt', 'couldnt', 'without', 'fail', 'failed',
]);

const INTENSIFIER_WORDS = new Set([
  'very', 'extremely', 'incredibly', 'absolutely', 'completely', 'utterly', 'deeply',
  'genuinely', 'literally', 'really', 'so', 'remarkably', 'unbelievably', 'strongly',
  'terribly', 'horribly', 'tremendously', 'exceptionally', 'immediately', 'constantly',
]);

export function preprocessText(text: string): string[] {
  const normalized = text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/n't\b/g, ' not')
    .replace(/'s\b/g, '')
    .replace(/'re\b/g, ' are')
    .replace(/'ve\b/g, ' have')
    .replace(/'ll\b/g, ' will')
    .replace(/'m\b/g, ' am')
    .replace(/can't\b/g, 'cannot')
    .replace(/won't\b/g, 'will not')
    .replace(/[^a-z0-9\s!?]/g, ' ');

  const rawTokens = normalized.split(/\s+/).filter(Boolean);
  const tokens: string[] = [];

  for (const tok of rawTokens) {
    if (tok === '!' || tok === '?') {
      tokens.push(tok === '!' ? '__EXCL__' : '__QUEST__');
      continue;
    }
    const clean = tok.replace(/[!?]/g, '');
    if (!clean || clean.length < 2) continue;
    // Include punctuation marker if the token itself ended with ! or ?
    if (tok.includes('!')) tokens.push('__EXCL__');
    if (tok.includes('?')) tokens.push('__QUEST__');
    if (STOP_WORDS.has(clean)) continue;
    // Simple lightweight suffix normalization (Porter-lite) to generalize unseen word forms
    const stemmed = stemLite(clean);
    tokens.push(stemmed);
  }

  return tokens;
}

function stemLite(word: string): string {
  if (word.length <= 4) return word;
  if (word.endsWith('ies') && word.length > 5) return word.slice(0, -3) + 'y';
  if (word.endsWith('ing') && word.length > 6) return word.slice(0, -3);
  if (word.endsWith('ed') && word.length > 5) return word.slice(0, -2);
  if (word.endsWith('ly') && word.length > 5) return word.slice(0, -2);
  if (word.endsWith('ness') && word.length > 7) return word.slice(0, -4);
  if (word.endsWith('ment') && word.length > 7) return word.slice(0, -4);
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 4) return word.slice(0, -1);
  return word;
}

function extractNgrams(tokens: string[]): string[] {
  const feats: string[] = [...tokens];
  for (let i = 0; i < tokens.length - 1; i++) {
    feats.push(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return feats;
}

function displayToken(tok: string): string {
  if (tok === '__EXCL__') return '!';
  if (tok === '__QUEST__') return '?';
  return tok.replace(/_/g, ' ');
}

function countSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return matches ? Math.max(1, matches.length) : 1;
}

export function extractTextStatistics(text: string): TextStatistics {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const characterCount = text.length;
  const characterCountNoSpaces = text.replace(/\s+/g, '').length;
  const sentences = trimmed
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const sentenceCount = Math.max(1, sentences.length);
  const cleanWords = words
    .map((w) => w.toLowerCase().replace(/[^a-z0-9']/g, ''))
    .filter(Boolean);
  const totalWordChars = cleanWords.reduce((acc, w) => acc + w.length, 0);
  const avgWordLength = cleanWords.length ? Number((totalWordChars / cleanWords.length).toFixed(2)) : 0;
  const avgWordsPerSentence = Number((wordCount / sentenceCount).toFixed(2));
  const exclamationCount = (text.match(/!/g) || []).length;
  const questionMarkCount = (text.match(/\?/g) || []).length;
  const letters = text.match(/[A-Za-z]/g) || [];
  const uppers = text.match(/[A-Z]/g) || [];
  const uppercaseRatio = letters.length ? Number((uppers.length / letters.length).toFixed(3)) : 0;

  const totalSyllables = cleanWords.reduce((acc, w) => acc + countSyllables(w), 0);
  const fk =
    wordCount > 0
      ? 0.39 * (wordCount / sentenceCount) + 11.8 * (totalSyllables / wordCount) - 15.59
      : 0;
  const readabilityGrade = Number(Math.max(0, Math.min(18, fk)).toFixed(1));

  const negationTokens = Array.from(
    new Set(cleanWords.filter((w) => NEGATION_WORDS.has(w)))
  );
  const intensifierTokens = Array.from(
    new Set(cleanWords.filter((w) => INTENSIFIER_WORDS.has(w)))
  );
  const uniqueWords = new Set(cleanWords);
  const lexicalDiversity = cleanWords.length
    ? Number((uniqueWords.size / cleanWords.length).toFixed(2))
    : 0;

  return {
    wordCount,
    characterCount,
    characterCountNoSpaces,
    sentenceCount,
    avgWordLength,
    avgWordsPerSentence,
    exclamationCount,
    questionMarkCount,
    uppercaseRatio,
    readabilityGrade,
    hasNegation: negationTokens.length > 0,
    negationTokens,
    intensifierTokens,
    lexicalDiversity,
  };
}

interface SparseVector {
  indices: number[];
  values: number[];
}

interface TfidfVectorizerData {
  vocab: Record<string, number>;
  invVocab: string[];
  idf: number[];
}

interface LogisticModelData {
  labels: string[];
  // weights[classIdx][featureIdx]
  weights: number[][];
  biases: number[];
}

interface SerializedModelArtifact {
  version: string;
  algorithm: string;
  createdAt: string;
  notes: string;
  datasetSize: number;
  vectorizer: TfidfVectorizerData;
  classifiers: {
    mood: LogisticModelData;
    sentiment: LogisticModelData;
    emotion: LogisticModelData;
    intent: LogisticModelData;
  };
  metrics: {
    mood: ModelMetricsReport;
    sentiment: ModelMetricsReport;
    emotion: ModelMetricsReport;
    intent: ModelMetricsReport;
  };
  topFeaturesByMood: Record<string, { term: string; weight: number }[]>;
}

function fitTfidf(texts: string[]): TfidfVectorizerData {
  const docCount = texts.length;
  const docFreq = new Map<string, number>();

  for (const text of texts) {
    const feats = new Set(extractNgrams(preprocessText(text)));
    for (const f of feats) {
      docFreq.set(f, (docFreq.get(f) || 0) + 1);
    }
  }

  const vocab: Record<string, number> = {};
  const invVocab: string[] = [];
  const idf: number[] = [];

  for (const [term, df] of docFreq.entries()) {
    // Keep all unigrams appearing >= 1 time in small corpora, bigrams >= 1 if meaningful
    const isBigram = term.includes('_') && !term.includes('__EXCL__') && !term.includes('__QUEST__');
    if (isBigram && df < 1) continue;
    const idx = invVocab.length;
    vocab[term] = idx;
    invVocab.push(term);
    // Smooth IDF matching scikit-learn TfidfVectorizer(smooth_idf=True)
    idf.push(Math.log((1 + docCount) / (1 + df)) + 1);
  }

  return { vocab, invVocab, idf };
}

function transformTfidf(text: string, vec: TfidfVectorizerData): SparseVector {
  const feats = extractNgrams(preprocessText(text));
  const counts = new Map<number, number>();
  for (const f of feats) {
    const idx = vec.vocab[f];
    if (idx !== undefined) {
      counts.set(idx, (counts.get(idx) || 0) + 1);
    }
  }

  const indices: number[] = [];
  const values: number[] = [];
  let normSq = 0;

  for (const [idx, count] of counts.entries()) {
    // Sublinear TF scaling * smooth IDF
    const tf = 1 + Math.log(count);
    const val = tf * vec.idf[idx];
    indices.push(idx);
    values.push(val);
    normSq += val * val;
  }

  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (let i = 0; i < values.length; i++) {
      values[i] /= norm;
    }
  }

  return { indices, values };
}

function softmax(logits: number[]): number[] {
  const maxLogit = Math.max(...logits);
  const exps = logits.map((x) => Math.exp(x - maxLogit));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => (sum > 0 ? e / sum : 1 / logits.length));
}

function trainLogisticRegression(
  vectors: SparseVector[],
  yLabels: string[],
  classes: readonly string[],
  numFeatures: number,
  options: { epochs?: number; lr?: number; l2?: number } = {}
): LogisticModelData {
  const numClasses = classes.length;
  const epochs = options.epochs ?? 340;
  const lr = options.lr ?? 2.1;
  const l2 = options.l2 ?? 0.0020;
  const n = vectors.length;

  const classIndex = new Map<string, number>();
  classes.forEach((c, idx) => classIndex.set(c, idx));
  const y = yLabels.map((lbl) => classIndex.get(lbl) ?? 0);

  // Class frequency inverse weighting to handle modest class imbalance
  const classCounts = new Array(numClasses).fill(0);
  for (const yi of y) classCounts[yi]++;
  const classWeights = classCounts.map((cnt) => (cnt > 0 ? n / (numClasses * cnt) : 1));

  const weights: number[][] = Array.from({ length: numClasses }, () =>
    new Array(numFeatures).fill(0)
  );
  const biases: number[] = new Array(numClasses).fill(0);

  // Batch gradient descent with L2 regularization (convex, deterministic)
  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradW: number[][] = Array.from({ length: numClasses }, () =>
      new Array(numFeatures).fill(0)
    );
    const gradB: number[] = new Array(numClasses).fill(0);
    const stepLr = lr / (1 + epoch * 0.003);

    for (let i = 0; i < n; i++) {
      const vec = vectors[i];
      const logits = new Array(numClasses);
      for (let c = 0; c < numClasses; c++) {
        let dot = biases[c];
        const wc = weights[c];
        for (let k = 0; k < vec.indices.length; k++) {
          dot += wc[vec.indices[k]] * vec.values[k];
        }
        logits[c] = dot;
      }

      const probs = softmax(logits);
      const target = y[i];
      const sampleW = classWeights[target];

      for (let c = 0; c < numClasses; c++) {
        const diff = (probs[c] - (c === target ? 1 : 0)) * sampleW;
        gradB[c] += diff;
        const gc = gradW[c];
        for (let k = 0; k < vec.indices.length; k++) {
          gc[vec.indices[k]] += diff * vec.values[k];
        }
      }
    }

    const invN = 1 / Math.max(1, n);
    for (let c = 0; c < numClasses; c++) {
      biases[c] -= stepLr * gradB[c] * invN;
      const wc = weights[c];
      const gc = gradW[c];
      for (let j = 0; j < numFeatures; j++) {
        const reg = l2 * wc[j];
        wc[j] -= stepLr * (gc[j] * invN + reg);
      }
    }
  }

  return { labels: [...classes], weights, biases };
}

function predictModel(vec: SparseVector, model: LogisticModelData): ClassProbability[] {
  const logits = model.labels.map((_, c) => {
    let dot = model.biases[c];
    const wc = model.weights[c];
    for (let k = 0; k < vec.indices.length; k++) {
      dot += wc[vec.indices[k]] * vec.values[k];
    }
    return dot;
  });

  const probs = softmax(logits);
  return model.labels
    .map((label, i) => ({
      label,
      probability: Number(probs[i].toFixed(4)),
    }))
    .sort((a, b) => b.probability - a.probability);
}

// Deterministic seeded shuffle for reproducible stratified splits
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function stratifiedSplit(
  examples: TrainingExample[],
  testRatio = 0.2,
  seed = 42
): { train: TrainingExample[]; test: TrainingExample[] } {
  const rng = mulberry32(seed);
  const byMood = new Map<string, TrainingExample[]>();
  for (const ex of examples) {
    const arr = byMood.get(ex.mood) || [];
    arr.push(ex);
    byMood.set(ex.mood, arr);
  }

  const train: TrainingExample[] = [];
  const test: TrainingExample[] = [];

  for (const [, group] of byMood.entries()) {
    const shuffled = [...group];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const testCount = Math.max(1, Math.round(shuffled.length * testRatio));
    test.push(...shuffled.slice(0, testCount));
    train.push(...shuffled.slice(testCount));
  }

  return { train, test };
}

function evaluateModel(
  task: 'mood' | 'sentiment' | 'emotion' | 'intent',
  model: LogisticModelData,
  testVectors: SparseVector[],
  testLabels: string[],
  trainSize: number
): ModelMetricsReport {
  const labels = model.labels;
  const k = labels.length;
  const idxMap = new Map<string, number>();
  labels.forEach((l, i) => idxMap.set(l, i));

  const confusionMatrix: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  let correct = 0;

  for (let i = 0; i < testVectors.length; i++) {
    const preds = predictModel(testVectors[i], model);
    const predIdx = idxMap.get(preds[0].label) ?? 0;
    const trueIdx = idxMap.get(testLabels[i]) ?? 0;
    confusionMatrix[trueIdx][predIdx]++;
    if (predIdx === trueIdx) correct++;
  }

  const total = Math.max(1, testVectors.length);
  const accuracy = Number((correct / total).toFixed(4));

  const perClass: ClassMetrics[] = labels.map((label, c) => {
    const tp = confusionMatrix[c][c];
    let fp = 0;
    let fn = 0;
    let support = 0;
    for (let i = 0; i < k; i++) {
      support += confusionMatrix[c][i];
      if (i !== c) {
        fn += confusionMatrix[c][i];
        fp += confusionMatrix[i][c];
      }
    }
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return {
      label,
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      f1: Number(f1.toFixed(4)),
      support,
    };
  });

  const activeClasses = perClass.filter((c) => c.support > 0);
  const denom = Math.max(1, activeClasses.length);
  const macroPrecision = Number(
    (activeClasses.reduce((a, b) => a + b.precision, 0) / denom).toFixed(4)
  );
  const macroRecall = Number(
    (activeClasses.reduce((a, b) => a + b.recall, 0) / denom).toFixed(4)
  );
  const macroF1 = Number((activeClasses.reduce((a, b) => a + b.f1, 0) / denom).toFixed(4));
  const weightedF1 = Number(
    (perClass.reduce((a, b) => a + b.f1 * b.support, 0) / total).toFixed(4)
  );

  return {
    task,
    labels,
    accuracy,
    macroPrecision,
    macroRecall,
    macroF1,
    weightedF1,
    trainSize,
    testSize: testVectors.length,
    perClass,
    confusionMatrix,
  };
}

function extractTopFeaturesByMood(
  model: LogisticModelData,
  vec: TfidfVectorizerData,
  topN = 10
): Record<string, { term: string; weight: number }[]> {
  const result: Record<string, { term: string; weight: number }[]> = {};
  model.labels.forEach((label, c) => {
    const wc = model.weights[c];
    const ranked = wc
      .map((weight, j) => ({ term: displayToken(vec.invVocab[j]), weight }))
      .filter((item) => item.term.length > 0 && item.weight > 0)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, topN)
      .map((item) => ({ term: item.term, weight: Number(item.weight.toFixed(3)) }));
    result[label] = ranked;
  });
  return result;
}

const MODELS_DIR = path.resolve(process.cwd(), 'data', 'models');

export class SentenceMLEngine {
  private artifact: SerializedModelArtifact | null = null;
  private modelHistory: ModelVersionRecord[] = [];

  constructor() {
    if (!fs.existsSync(MODELS_DIR)) {
      fs.mkdirSync(MODELS_DIR, { recursive: true });
    }
  }

  public initOrTrain(examples: TrainingExample[], notes = 'Initial stratified baseline training'): ModelVersionRecord {
    const activePath = path.join(MODELS_DIR, 'active.json');
    const historyPath = path.join(MODELS_DIR, 'registry.json');

    if (fs.existsSync(historyPath)) {
      try {
        this.modelHistory = JSON.parse(fs.readFileSync(historyPath, 'utf-8'));
      } catch {
        this.modelHistory = [];
      }
    }

    if (fs.existsSync(activePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(activePath, 'utf-8')) as SerializedModelArtifact;
        if (
          parsed &&
          parsed.vectorizer &&
          parsed.classifiers &&
          parsed.metrics &&
          parsed.datasetSize >= examples.length
        ) {
          this.artifact = parsed;
          if (this.modelHistory.length === 0) {
            const rec = this.toVersionRecord(parsed, true);
            this.modelHistory = [rec];
            fs.writeFileSync(historyPath, JSON.stringify(this.modelHistory, null, 2), 'utf-8');
          }
          return this.modelHistory.find((m) => m.active) ?? this.toVersionRecord(parsed, true);
        }
      } catch {
        // Fall through to retrain cleanly
      }
    }

    return this.train(examples, notes);
  }

  public train(examples: TrainingExample[], notes = 'Manual retrain on updated corpus'): ModelVersionRecord {
    if (examples.length < 18) {
      throw new Error('At least 18 labeled examples are required to train the classifier.');
    }

    // Step 1: Deterministic 80/20 stratified train/test split for honest held-out evaluation
    const { train, test } = stratifiedSplit(examples, 0.2, 42);
    const evalVec = fitTfidf(train.map((e) => e.text));
    const evalTrainX = train.map((e) => transformTfidf(e.text, evalVec));
    const evalTestX = test.map((e) => transformTfidf(e.text, evalVec));

    const evalMood = trainLogisticRegression(evalTrainX, train.map((e) => e.mood), MOOD_LABELS, evalVec.invVocab.length);
    const evalSent = trainLogisticRegression(evalTrainX, train.map((e) => e.sentiment), SENTIMENT_LABELS, evalVec.invVocab.length);
    const evalEmot = trainLogisticRegression(evalTrainX, train.map((e) => e.emotion), EMOTION_LABELS, evalVec.invVocab.length);
    const evalInt = trainLogisticRegression(evalTrainX, train.map((e) => e.intent), INTENT_LABELS, evalVec.invVocab.length);

    const metrics = {
      mood: evaluateModel('mood', evalMood, evalTestX, test.map((e) => e.mood), train.length),
      sentiment: evaluateModel('sentiment', evalSent, evalTestX, test.map((e) => e.sentiment), train.length),
      emotion: evaluateModel('emotion', evalEmot, evalTestX, test.map((e) => e.emotion), train.length),
      intent: evaluateModel('intent', evalInt, evalTestX, test.map((e) => e.intent), train.length),
    };

    // Step 2: Fit production inference models on the full approved corpus after recording held-out metrics
    const fullVec = fitTfidf(examples.map((e) => e.text));
    const fullX = examples.map((e) => transformTfidf(e.text, fullVec));

    const moodModel = trainLogisticRegression(fullX, examples.map((e) => e.mood), MOOD_LABELS, fullVec.invVocab.length);
    const sentimentModel = trainLogisticRegression(fullX, examples.map((e) => e.sentiment), SENTIMENT_LABELS, fullVec.invVocab.length);
    const emotionModel = trainLogisticRegression(fullX, examples.map((e) => e.emotion), EMOTION_LABELS, fullVec.invVocab.length);
    const intentModel = trainLogisticRegression(fullX, examples.map((e) => e.intent), INTENT_LABELS, fullVec.invVocab.length);

    const nextNum = this.modelHistory.length + 1;
    const version = `tfidf-logreg-v${nextNum}.0`;

    const artifact: SerializedModelArtifact = {
      version,
      algorithm: 'TF-IDF (1–2 n-grams, sublinear TF) + Multinomial Logistic Regression (L2)',
      createdAt: new Date().toISOString(),
      notes,
      datasetSize: examples.length,
      vectorizer: fullVec,
      classifiers: {
        mood: moodModel,
        sentiment: sentimentModel,
        emotion: emotionModel,
        intent: intentModel,
      },
      metrics,
      topFeaturesByMood: extractTopFeaturesByMood(moodModel, fullVec, 12),
    };

    this.artifact = artifact;
    const newRecord = this.toVersionRecord(artifact, true);
    this.modelHistory = [
      newRecord,
      ...this.modelHistory.map((m) => ({ ...m, active: false })),
    ];

    this.persistAtomically(path.join(MODELS_DIR, 'active.json'), artifact);
    this.persistAtomically(path.join(MODELS_DIR, `${version}.json`), artifact);
    this.persistAtomically(path.join(MODELS_DIR, 'registry.json'), this.modelHistory);

    return newRecord;
  }

  private persistAtomically(targetPath: string, payload: unknown): void {
    const tmpPath = `${targetPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload), 'utf-8');
    fs.renameSync(tmpPath, targetPath);
  }

  private toVersionRecord(a: SerializedModelArtifact, active: boolean): ModelVersionRecord {
    return {
      version: a.version,
      algorithm: a.algorithm,
      createdAt: a.createdAt,
      active,
      notes: a.notes,
      datasetSize: a.datasetSize,
      vocabularySize: a.vectorizer.invVocab.length,
      metrics: a.metrics,
      topFeaturesByMood: a.topFeaturesByMood,
    };
  }

  public isReady(): boolean {
    return this.artifact !== null;
  }

  public getActiveVersion(): ModelVersionRecord {
    if (!this.artifact) {
      throw new Error('ML model is not loaded.');
    }
    return this.toVersionRecord(this.artifact, true);
  }

  public getRegistry(): ModelVersionRecord[] {
    return this.modelHistory;
  }

  public predict(text: string): AnalysisPrediction {
    if (!this.artifact) {
      throw new Error('ML model is not loaded.');
    }

    const vec = transformTfidf(text, this.artifact.vectorizer);
    const statistics = extractTextStatistics(text);

    const moodProbs = predictModel(vec, this.artifact.classifiers.mood);
    const sentimentProbs = predictModel(vec, this.artifact.classifiers.sentiment);
    const emotionProbs = predictModel(vec, this.artifact.classifiers.emotion);
    const intentProbs = predictModel(vec, this.artifact.classifiers.intent);

    const topMood = moodProbs[0];
    const topSentiment = sentimentProbs[0];
    const topEmotion = emotionProbs[0];
    const topIntent = intentProbs[0];

    // Extract actual TF-IDF weighted keywords + contribution to winning mood logit
    const moodClassIdx = this.artifact.classifiers.mood.labels.indexOf(topMood.label);
    const moodWeights =
      moodClassIdx >= 0 ? this.artifact.classifiers.mood.weights[moodClassIdx] : [];

    const keywords: KeywordScore[] = vec.indices
      .map((featIdx, i) => {
        const rawTerm = this.artifact!.vectorizer.invVocab[featIdx];
        const term = displayToken(rawTerm);
        const tfidf = vec.values[i];
        const weight = moodWeights[featIdx] ?? 0;
        return {
          term,
          tfidfScore: Number(tfidf.toFixed(3)),
          weightContribution: Number((tfidf * weight).toFixed(3)),
          isPunct: rawTerm === '__EXCL__' || rawTerm === '__QUEST__',
        };
      })
      .filter((k) => !k.isPunct && k.term.length > 1)
      .sort((a, b) => Math.abs(b.weightContribution) - Math.abs(a.weightContribution) || b.tfidfScore - a.tfidfScore)
      .slice(0, 8)
      .map(({ term, tfidfScore, weightContribution }) => ({
        term,
        tfidfScore,
        weightContribution,
      }));

    // Build grounded, transparent explanation strictly from real model weights & stats
    const topPosDrivers = keywords
      .filter((k) => k.weightContribution > 0)
      .slice(0, 3)
      .map((k) => `"${k.term}"`);

    let explanation = `TF-IDF + Logistic Regression (${this.artifact.version}) classified mood as ${topMood.label} (${Math.round(topMood.probability * 100)}%) and sentiment as ${topSentiment.label} (${Math.round(topSentiment.probability * 100)}%).`;
    if (topPosDrivers.length > 0) {
      explanation += ` Strongest weighted features favoring ${topMood.label}: ${topPosDrivers.join(', ')}.`;
    } else {
      explanation += ` Few training vocabulary features overlapped strongly, so prediction leans toward baseline class priors.`;
    }
    if (statistics.hasNegation) {
      explanation += ` Negation cue detected (${statistics.negationTokens.join(', ')}).`;
    }
    if (statistics.exclamationCount > 0) {
      explanation += ` Exclamation punctuation (${statistics.exclamationCount}) also contributed to model features.`;
    }
    if (statistics.questionMarkCount > 0) {
      explanation += ` Question punctuation (${statistics.questionMarkCount}) factored into intent scoring.`;
    }

    return {
      mood: topMood.label as MoodLabel,
      moodConfidence: topMood.probability,
      moodProbabilities: moodProbs,
      sentiment: topSentiment.label as SentimentLabel,
      sentimentConfidence: topSentiment.probability,
      sentimentProbabilities: sentimentProbs,
      emotion: topEmotion.label as EmotionLabel,
      emotionConfidence: topEmotion.probability,
      emotionProbabilities: emotionProbs,
      intent: topIntent.label as IntentLabel,
      intentConfidence: topIntent.probability,
      intentProbabilities: intentProbs,
      explanation,
      keywords,
      statistics,
      modelVersion: this.artifact.version,
      engineType: 'classical_ml',
    };
  }
}

export const mlEngine = new SentenceMLEngine();
