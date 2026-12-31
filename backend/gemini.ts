import { GoogleGenAI } from '@google/genai';
import type {
  AnalysisPrediction,
  DeepAnalysisInsights,
  FaceEmotionResult,
  VoiceTranscriptionResult,
} from '../shared/types.ts';

const apiKeyOrNull = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return apiKey;
};

// Shared module-scope clients (audioAi requires v1beta for gemini-3.5-transcribe)
let sharedAi: GoogleGenAI | null = null;
let sharedAudioAi: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const key = apiKeyOrNull();
  if (!key) return null;
  if (!sharedAi) {
    sharedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedAi;
}

function getAudioGeminiClient(): GoogleGenAI | null {
  const key = apiKeyOrNull();
  if (!key) return null;
  if (!sharedAudioAi) {
    sharedAudioAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedAudioAi;
}

export function isGeminiConfigured(): boolean {
  return apiKeyOrNull() !== null;
}

export async function runDeepContextualAnalysis(
  text: string,
  mlBaseline: AnalysisPrediction
): Promise<DeepAnalysisInsights> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'Deep contextual analysis is currently unavailable because GEMINI_API_KEY is not configured on the server.'
    );
  }

  const prompt = `Analyze the following sentence or short passage deeply for contextual meaning, subtext, sarcasm/irony, emotional nuances, intent reasoning, audience impact, and constructive rewrites.

Compare your contextual reading against our classical TF-IDF + Logistic Regression baseline:
- Baseline Mood: ${mlBaseline.mood} (${Math.round(mlBaseline.moodConfidence * 100)}%)
- Baseline Sentiment: ${mlBaseline.sentiment}
- Baseline Emotion: ${mlBaseline.emotion}
- Baseline Intent: ${mlBaseline.intent}

Text to analyze:
"""
${text}
"""

Provide concise, accurate, analytical insights grounded strictly in the phrasing above.`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction:
      'You are an expert computational linguist and discourse analyst. Return precise, objective JSON following the schema. Never fabricate facts outside the provided text.',
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          contextualSummary: { type: 'string' },
          subtext: { type: 'string' },
          sarcasmOrIrony: {
            type: 'object',
            properties: {
              detected: { type: 'boolean' },
              likelihood: { type: 'string', enum: ['Low', 'Moderate', 'High'] },
              reasoning: { type: 'string' },
            },
            required: ['detected', 'likelihood', 'reasoning'],
          },
          toneNuances: {
            type: 'array',
            items: { type: 'string' },
          },
          emotionalShifts: { type: 'string' },
          intentReasoning: { type: 'string' },
          audienceImpact: { type: 'string' },
          suggestedRewrites: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                text: { type: 'string' },
              },
              required: ['label', 'text'],
            },
          },
          linguisticMarkers: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: [
          'contextualSummary',
          'subtext',
          'sarcasmOrIrony',
          'toneNuances',
          'emotionalShifts',
          'intentReasoning',
          'audienceImpact',
          'suggestedRewrites',
          'linguisticMarkers',
        ],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Deep contextual analysis returned an empty response.');
  }

  const parsed = JSON.parse(raw) as Omit<DeepAnalysisInsights, 'engine'>;
  return {
    ...parsed,
    engine: 'Gemini Contextual Reasoning',
  };
}

export async function analyzeFaceEmotion(
  base64Image: string,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
): Promise<FaceEmotionResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'Face emotion detection requires GEMINI_API_KEY configured on the server.'
    );
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: base64Image,
      },
      {
        type: 'text',
        text: 'Analyze the visible facial expression and emotional cues in this image carefully. If no clear human face is visible, set faceDetected to false and explain briefly in summary. Never identify the person or guess sensitive demographics. Return structured JSON strictly matching the schema. The emotionBreakdown probabilities must sum to approximately 1.0.',
      },
    ],
    system_instruction:
      'You are an objective facial-expression analysis system for an affective computing application. Describe only visible expression cues (eyes, eyebrows, mouth, posture). Never infer identity, race, age, or health diagnoses.',
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          faceDetected: { type: 'boolean' },
          dominantMood: {
            type: 'string',
            enum: ['Happy', 'Sad', 'Angry', 'Excited', 'Fearful', 'Neutral'],
          },
          dominantEmotion: {
            type: 'string',
            enum: ['Joy', 'Sadness', 'Anger', 'Fear', 'Surprise', 'Disgust', 'Neutral'],
          },
          sentiment: {
            type: 'string',
            enum: ['Positive', 'Negative', 'Neutral'],
          },
          confidence: { type: 'number' },
          emotionBreakdown: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                probability: { type: 'number' },
              },
              required: ['label', 'probability'],
            },
          },
          facialCues: {
            type: 'object',
            properties: {
              eyes: { type: 'string' },
              eyebrows: { type: 'string' },
              mouth: { type: 'string' },
              overallPosture: { type: 'string' },
            },
            required: ['eyes', 'eyebrows', 'mouth', 'overallPosture'],
          },
          energyLevel: { type: 'string', enum: ['Low', 'Moderate', 'High'] },
          summary: { type: 'string' },
          suggestedReflectionSentence: { type: 'string' },
        },
        required: [
          'faceDetected',
          'dominantMood',
          'dominantEmotion',
          'sentiment',
          'confidence',
          'emotionBreakdown',
          'facialCues',
          'energyLevel',
          'summary',
          'suggestedReflectionSentence',
        ],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Face emotion analysis returned an empty response.');
  }

  const parsed = JSON.parse(raw) as Omit<FaceEmotionResult, 'engine'>;
  return {
    ...parsed,
    confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0)),
    emotionBreakdown: (parsed.emotionBreakdown || [])
      .map((item) => ({
        label: String(item.label),
        probability: Math.max(0, Math.min(1, Number(item.probability) || 0)),
      }))
      .sort((a, b) => b.probability - a.probability),
    engine: 'Gemini Multimodal Vision',
  };
}

export async function transcribeAudioClip(
  base64Audio: string,
  mimeType: string,
  languageHint?: string
): Promise<VoiceTranscriptionResult> {
  const audioAi = getAudioGeminiClient();
  if (!audioAi) {
    throw new Error(
      'Audio transcription requires GEMINI_API_KEY configured on the server.'
    );
  }

  const instruction = languageHint
    ? `Transcribe this spoken audio accurately. Preferred language hint: ${languageHint}. Return only the clean spoken transcript text without timestamps or commentary.`
    : 'Transcribe this spoken audio accurately. Return only the clean spoken transcript text without timestamps or commentary.';

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: base64Audio,
        mime_type: mimeType,
      },
      {
        type: 'text',
        text: instruction,
      },
    ],
    store: false,
  });

  const transcript = interaction.output_text?.trim() || '';
  if (!transcript) {
    throw new Error('No clear speech could be transcribed from this audio clip.');
  }

  return {
    transcript,
    detectedLanguage: languageHint || 'Auto-detected',
    engine: 'Gemini Speech Transcription',
  };
}

export interface ToneRewriteVariation {
  tone: string;
  description: string;
  text: string;
}

export async function rewriteToneVariationsWithGemini(
  text: string
): Promise<ToneRewriteVariation[]> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }

  const prompt = `Rewrite the following sentence into exactly 6 distinct, natural variations preserving core meaning while transforming tone:
1. Professional
2. Friendly
3. Empathetic
4. Confident
5. Concise
6. Academic

Original sentence:
"""
${text}
"""

Return JSON matching the schema. Keep each rewrite clear and ready to use immediately.`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction:
      'You are an executive writing coach and computational linguist. Return crisp JSON containing 6 faithful tone rewrites.',
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          variations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                tone: { type: 'string' },
                description: { type: 'string' },
                text: { type: 'string' },
              },
              required: ['tone', 'description', 'text'],
            },
          },
        },
        required: ['variations'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) throw new Error('Empty rewrite response.');
  const parsed = JSON.parse(raw) as { variations: ToneRewriteVariation[] };
  return (parsed.variations || []).slice(0, 6);
}

