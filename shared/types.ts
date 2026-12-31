export type MoodLabel = 'Happy' | 'Sad' | 'Angry' | 'Excited' | 'Fearful' | 'Neutral';
export type SentimentLabel = 'Positive' | 'Negative' | 'Neutral';
export type EmotionLabel =
  | 'Joy'
  | 'Sadness'
  | 'Anger'
  | 'Fear'
  | 'Surprise'
  | 'Disgust'
  | 'Neutral';
export type IntentLabel =
  | 'Question'
  | 'Request'
  | 'Complaint'
  | 'Appreciation'
  | 'Suggestion'
  | 'Statement'
  | 'Command'
  | 'Feedback';

export type AnalysisMode = 'ml' | 'deep';
export type UserRole = 'user' | 'admin';

export const MOOD_LABELS: readonly MoodLabel[] = [
  'Happy',
  'Sad',
  'Angry',
  'Excited',
  'Fearful',
  'Neutral',
] as const;

export const SENTIMENT_LABELS: readonly SentimentLabel[] = [
  'Positive',
  'Negative',
  'Neutral',
] as const;

export const EMOTION_LABELS: readonly EmotionLabel[] = [
  'Joy',
  'Sadness',
  'Anger',
  'Fear',
  'Surprise',
  'Disgust',
  'Neutral',
] as const;

export const INTENT_LABELS: readonly IntentLabel[] = [
  'Question',
  'Request',
  'Complaint',
  'Appreciation',
  'Suggestion',
  'Statement',
  'Command',
  'Feedback',
] as const;

export interface ClassProbability {
  label: string;
  probability: number;
}

export interface KeywordScore {
  term: string;
  tfidfScore: number;
  weightContribution: number;
}

export interface TextStatistics {
  wordCount: number;
  characterCount: number;
  characterCountNoSpaces: number;
  sentenceCount: number;
  avgWordLength: number;
  avgWordsPerSentence: number;
  exclamationCount: number;
  questionMarkCount: number;
  uppercaseRatio: number;
  readabilityGrade: number;
  hasNegation: boolean;
  negationTokens: string[];
  intensifierTokens: string[];
  lexicalDiversity: number;
}

export interface DeepAnalysisInsights {
  contextualSummary: string;
  subtext: string;
  sarcasmOrIrony: {
    detected: boolean;
    likelihood: 'Low' | 'Moderate' | 'High';
    reasoning: string;
  };
  toneNuances: string[];
  emotionalShifts: string;
  intentReasoning: string;
  audienceImpact: string;
  suggestedRewrites: {
    label: string;
    text: string;
  }[];
  linguisticMarkers: string[];
  engine: 'Gemini Contextual Reasoning';
}

export interface AnalysisPrediction {
  mood: MoodLabel;
  moodConfidence: number;
  moodProbabilities: ClassProbability[];
  sentiment: SentimentLabel;
  sentimentConfidence: number;
  sentimentProbabilities: ClassProbability[];
  emotion: EmotionLabel;
  emotionConfidence: number;
  emotionProbabilities: ClassProbability[];
  intent: IntentLabel;
  intentConfidence: number;
  intentProbabilities: ClassProbability[];
  explanation: string;
  keywords: KeywordScore[];
  statistics: TextStatistics;
  modelVersion: string;
  engineType: 'classical_ml';
  deepInsights?: DeepAnalysisInsights;
}

export interface AnalysisRecord extends AnalysisPrediction {
  id: string;
  userId: string;
  text: string;
  mode: AnalysisMode;
  isFavorite: boolean;
  shareToken: string | null;
  isShared: boolean;
  sourceLabel?: string;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  status: 'active' | 'suspended';
  createdAt: string;
  lastLoginAt: string | null;
  analysisCount: number;
}

export interface UserSettings {
  theme: 'light' | 'dark' | 'system';
  defaultMode: AnalysisMode;
  saveHistoryByDefault: boolean;
  emailNotifications: boolean;
}

export interface TrainingExample {
  id: string;
  text: string;
  mood: MoodLabel;
  sentiment: SentimentLabel;
  emotion: EmotionLabel;
  intent: IntentLabel;
  source: 'curated_baseline' | 'review_queue' | 'user_custom';
  reviewed: boolean;
  updatedAt: string;
}

export interface ClassMetrics {
  label: string;
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface ModelMetricsReport {
  task: 'mood' | 'sentiment' | 'emotion' | 'intent';
  labels: string[];
  accuracy: number;
  macroPrecision: number;
  macroRecall: number;
  macroF1: number;
  weightedF1: number;
  trainSize: number;
  testSize: number;
  perClass: ClassMetrics[];
  confusionMatrix: number[][];
}

export interface ModelVersionRecord {
  version: string;
  algorithm: string;
  createdAt: string;
  active: boolean;
  notes: string;
  datasetSize: number;
  vocabularySize: number;
  metrics: {
    mood: ModelMetricsReport;
    sentiment: ModelMetricsReport;
    emotion: ModelMetricsReport;
    intent: ModelMetricsReport;
  };
  topFeaturesByMood: Record<string, { term: string; weight: number }[]>;
}

export interface AnalyticsSummary {
  totalAnalyses: number;
  favoritesCount: number;
  sharedCount: number;
  avgMoodConfidence: number;
  dominantMood: MoodLabel | null;
  dominantSentiment: SentimentLabel | null;
  moodDistribution: { label: string; count: number }[];
  sentimentDistribution: { label: string; count: number }[];
  emotionDistribution: { label: string; count: number }[];
  intentDistribution: { label: string; count: number }[];
  activityTimeline: { date: string; count: number }[];
  confidenceHistogram: { bucket: string; count: number }[];
  modeBreakdown: { mode: AnalysisMode; count: number }[];
  topKeywords: { term: string; count: number; avgScore: number }[];
}

export interface StructuredLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  event: string;
  details: string;
  userId?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  createdAt: string;
  type: 'analysis' | 'model' | 'security';
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface FaceEmotionResult {
  dominantMood: MoodLabel;
  dominantEmotion: EmotionLabel;
  sentiment: SentimentLabel;
  confidence: number;
  emotionBreakdown: ClassProbability[];
  facialCues: {
    eyes: string;
    eyebrows: string;
    mouth: string;
    overallPosture: string;
  };
  energyLevel: 'Low' | 'Moderate' | 'High';
  summary: string;
  suggestedReflectionSentence: string;
  faceDetected: boolean;
  engine: 'Gemini Multimodal Vision';
}

export interface VoiceTranscriptionResult {
  transcript: string;
  detectedLanguage: string;
  engine: 'Gemini Speech Transcription';
}

