import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  EMOTION_LABELS,
  INTENT_LABELS,
  MOOD_LABELS,
  SENTIMENT_LABELS,
  type AnalysisRecord,
  type NotificationItem,
  type UserProfile,
} from './shared/types.ts';
import {
  analyzeFaceEmotion,
  isGeminiConfigured,
  rewriteToneVariationsWithGemini,
  runDeepContextualAnalysis,
  transcribeAudioClip,
  type ToneRewriteVariation,
} from './backend/gemini.ts';
import { mlEngine } from './backend/ml/engine.ts';
import { mysqlService } from './backend/mysql.ts';
import { signJwt, store, verifyJwt, verifyPassword, type StoredUser } from './backend/store.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// --- Request augmentation ---
interface AuthedRequest extends Request {
  user?: StoredUser;
}

// --- Simple sliding-window rate limiter ---
const rateBuckets = new Map<string, number[]>();
function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (hits.length >= maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

// --- Authentication & Authorization middlewares ---
function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyJwt(token);
  if (!payload) {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return;
  }
  const user = store.findUserById(payload.sub);
  if (!user) {
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }
  if (user.status !== 'active') {
    res.status(403).json({ error: 'This account has been suspended by an administrator.' });
    return;
  }
  req.user = user;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.user?.role !== 'admin') {
      res.status(403).json({ error: 'Administrator permission required.' });
      return;
    }
    next();
  });
}

// --- Validation schemas ---
const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().trim().email('Enter a valid email address.').max(140),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(140),
  password: z.string().min(1, 'Password is required.').max(128),
});

const analyzeSchema = z.object({
  text: z
    .string()
    .trim()
    .min(3, 'Enter at least 3 characters to analyze.')
    .max(4000, 'Text must be 4,000 characters or fewer.'),
  mode: z.enum(['ml', 'deep']).default('ml'),
  save: z.boolean().optional().default(true),
  sourceLabel: z.string().trim().max(60).optional(),
});

const bulkSchema = z.object({
  items: z
    .array(
      z.string().trim().min(2).max(1500)
    )
    .min(1, 'Provide at least one sentence.')
    .max(100, 'Maximum 100 sentences per batch.'),
  saveToHistory: z.boolean().optional().default(false),
  sourceLabel: z.string().trim().max(60).optional(),
});

const compareSchema = z.object({
  textA: z.string().trim().min(3, 'Enter text for Sentence A.').max(2500),
  textB: z.string().trim().min(3, 'Enter text for Sentence B.').max(2500),
});

const profileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80),
});

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

const settingsSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']).optional(),
  defaultMode: z.enum(['ml', 'deep']).optional(),
  saveHistoryByDefault: z.boolean().optional(),
  emailNotifications: z.boolean().optional(),
});

const trainingExampleSchema = z.object({
  text: z.string().trim().min(6, 'Training sentence must be at least 6 characters.').max(500),
  mood: z.enum(MOOD_LABELS as unknown as [string, ...string[]]),
  sentiment: z.enum(SENTIMENT_LABELS as unknown as [string, ...string[]]),
  emotion: z.enum(EMOTION_LABELS as unknown as [string, ...string[]]),
  intent: z.enum(INTENT_LABELS as unknown as [string, ...string[]]),
  source: z.enum(['curated_baseline', 'review_queue', 'user_custom']).optional(),
  reviewed: z.boolean().optional(),
});

const retrainSchema = z.object({
  notes: z.string().trim().max(160).optional(),
});

function formatZodError(err: z.ZodError): string {
  return err.issues[0]?.message || 'Invalid request input.';
}

async function createApp() {
  // Connect to XAMPP MySQL `sentiment` database if available (auto-creates all 11 tables & seeds corpus)
  const mysqlSnapshot = await mysqlService.connectAndBootstrap(store.getTrainingExamples());
  if (mysqlSnapshot) {
    store.hydrateFromExternal(mysqlSnapshot);
    store.setMirror(mysqlService);
  }

  // Train or load active ML model on boot (uses `sentiment` training_examples when MySQL is connected)
  const activeModelAtBoot = mlEngine.initOrTrain(
    store.getTrainingExamples(),
    'Initial stratified baseline training'
  );
  mysqlService.saveModelVersion(activeModelAtBoot);
  store.addLog(
    'info',
    'ml_model_loaded',
    `Active model ${activeModelAtBoot.version} loaded (${activeModelAtBoot.datasetSize} examples, mood acc ${(activeModelAtBoot.metrics.mood.accuracy * 100).toFixed(1)}%).`
  );

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  // Basic security headers (no X-Frame-Options to remain compatible with preview iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // --- Health & Readiness ---
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'sentence-analysis-ai',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1/ready', (_req, res) => {
    const modelReady = mlEngine.isReady();
    res.status(modelReady ? 200 : 503).json({
      ready: modelReady,
      modelReady,
      activeModel: modelReady ? mlEngine.getActiveVersion().version : null,
      deepAnalysisAvailable: isGeminiConfigured(),
      hasAdmin: store.hasAdmin(),
      database: mysqlService.isConnected() ? `mysql:${mysqlService.getDatabaseName()}` : 'local_json',
    });
  });

  // --- Public Live Sample Analyzer (no auth required, rate-limited) ---
  app.post(
    '/api/v1/public/analyze',
    createRateLimiter(120, 60_000),
    (req, res) => {
      const parsed = z
        .object({
          text: z.string().trim().min(3, 'Enter at least 3 characters.').max(1200),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const prediction = mlEngine.predict(parsed.data.text);
      res.json(prediction);
    }
  );

  // Public summary of active ML evaluation metrics (non-private)
  app.get('/api/v1/public/model-summary', (_req, res) => {
    const active = mlEngine.getActiveVersion();
    res.json({
      version: active.version,
      algorithm: active.algorithm,
      datasetSize: active.datasetSize,
      vocabularySize: active.vocabularySize,
      createdAt: active.createdAt,
      moodAccuracy: active.metrics.mood.accuracy,
      moodMacroF1: active.metrics.mood.macroF1,
      sentimentAccuracy: active.metrics.sentiment.accuracy,
      intentAccuracy: active.metrics.intent.accuracy,
      deepAnalysisAvailable: isGeminiConfigured(),
    });
  });

  // Public Shared Report (strictly opted-in via explicit token; omits private owner info)
  app.get('/api/v1/shared/:token', createRateLimiter(60, 60_000), (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{16,64}$/i.test(token)) {
      res.status(404).json({ error: 'Shared report not found or has been revoked.' });
      return;
    }
    const rec = store.getSharedAnalysis(token);
    if (!rec) {
      res.status(404).json({ error: 'Shared report not found or has been revoked.' });
      return;
    }
    res.json({
      id: rec.id,
      text: rec.text,
      mode: rec.mode,
      mood: rec.mood,
      moodConfidence: rec.moodConfidence,
      moodProbabilities: rec.moodProbabilities,
      sentiment: rec.sentiment,
      sentimentConfidence: rec.sentimentConfidence,
      sentimentProbabilities: rec.sentimentProbabilities,
      emotion: rec.emotion,
      emotionConfidence: rec.emotionConfidence,
      emotionProbabilities: rec.emotionProbabilities,
      intent: rec.intent,
      intentConfidence: rec.intentConfidence,
      intentProbabilities: rec.intentProbabilities,
      explanation: rec.explanation,
      keywords: rec.keywords,
      statistics: rec.statistics,
      modelVersion: rec.modelVersion,
      engineType: rec.engineType,
      deepInsights: rec.deepInsights,
      createdAt: rec.createdAt,
    });
  });

  // --- Auth Routes ---
  app.post('/api/v1/auth/register', createRateLimiter(12, 60_000), (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }
    try {
      const user = store.createUser({
        name: parsed.data.name,
        email: parsed.data.email,
        password: parsed.data.password,
        role: 'user',
      });
      const token = signJwt(user);
      mysqlService.recordUserLogin({
        userId: user.id,
        userName: user.name,
        email: user.email,
        loginMethod: 'register',
        ipAddress: req.ip || req.socket.remoteAddress,
        userAgent: String(req.headers['user-agent'] || ''),
      });
      store.addLog('info', 'user_registered', `New account registered (${user.email}).`, user.id);
      res.status(201).json({
        token,
        user: store.toUserProfile(user),
        settings: store.getSettings(user.id),
        hasAdmin: store.hasAdmin(),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      store.addLog('error', 'register_failed', String(err));
      res.status(500).json({ error: 'Unable to create account right now.' });
    }
  });

  app.post('/api/v1/auth/login', createRateLimiter(20, 60_000), (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }
    const user = store.findUserByEmail(parsed.data.email);
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'This account is suspended. Contact an administrator.' });
      return;
    }
    store.updateUserLastLogin(user.id);
    mysqlService.recordUserLogin({
      userId: user.id,
      userName: user.name,
      email: user.email,
      loginMethod: 'password',
      ipAddress: req.ip || req.socket.remoteAddress,
      userAgent: String(req.headers['user-agent'] || ''),
    });
    const token = signJwt(user);
    store.addLog('info', 'user_login', `User signed in (${user.email}).`, user.id);
    res.json({
      token,
      user: store.toUserProfile(user),
      settings: store.getSettings(user.id),
      hasAdmin: store.hasAdmin(),
    });
  });

  // Passwordless 1-click workspace access (creates/uses a dedicated workspace profile with random internal credential)
  app.post('/api/v1/auth/guest', createRateLimiter(30, 60_000), (req, res) => {
    const guestEmail = 'workspace@local.sentenceai';
    let user = store.findUserByEmail(guestEmail);
    if (!user) {
      user = store.createUser({
        name: 'Workspace User',
        email: guestEmail,
        password: crypto.randomBytes(32).toString('hex'),
        role: 'user',
      });
      store.addLog('info', 'guest_workspace_created', 'Initialized passwordless workspace profile.', user.id);
    } else {
      store.updateUserLastLogin(user.id);
    }
    mysqlService.recordUserLogin({
      userId: user.id,
      userName: user.name,
      email: user.email,
      loginMethod: 'guest',
      ipAddress: req.ip || req.socket.remoteAddress,
      userAgent: String(req.headers['user-agent'] || ''),
    });
    const token = signJwt(user);
    res.json({
      token,
      user: store.toUserProfile(user),
      settings: store.getSettings(user.id),
      hasAdmin: store.hasAdmin(),
    });
  });

  app.get('/api/v1/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    res.json({
      user: store.toUserProfile(user),
      settings: store.getSettings(user.id),
      hasAdmin: store.hasAdmin(),
      deepAnalysisAvailable: isGeminiConfigured(),
    });
  });

  // One-time safe admin claim (only works when no admin exists yet)
  app.post('/api/v1/auth/claim-admin', requireAuth, createRateLimiter(5, 60_000), (req: AuthedRequest, res) => {
    const user = req.user!;
    const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    if (store.hasAdmin() && !envPasscode) {
      res.status(409).json({ error: 'An administrator has already been configured.' });
      return;
    }
    const parsed = z
      .object({
        credential: z.string().min(1, 'Enter your password to confirm.').max(128),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }

    if (envPasscode) {
      const a = Buffer.from(parsed.data.credential);
      const b = Buffer.from(envPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ error: 'Invalid administrator bootstrap passcode.' });
        return;
      }
    } else {
      if (!verifyPassword(parsed.data.credential, user.passwordHash, user.passwordSalt)) {
        res.status(403).json({ error: 'Password verification failed.' });
        return;
      }
    }

    const updated = store.promoteToAdmin(user.id)!;
    const token = signJwt(updated);
    store.addLog('warn', 'admin_claimed', `Administrator role claimed by ${updated.email}.`, updated.id);
    res.json({
      token,
      user: store.toUserProfile(updated),
      hasAdmin: true,
    });
  });

  // --- Profile & Account Settings ---
  app.patch('/api/v1/account/profile', requireAuth, (req: AuthedRequest, res) => {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }
    const updated = store.updateUserProfile(req.user!.id, parsed.data.name);
    if (!updated) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    store.addLog('info', 'profile_updated', `Profile updated for ${updated.email}.`, updated.id);
    res.json({ user: store.toUserProfile(updated) });
  });

  app.post('/api/v1/account/password', requireAuth, createRateLimiter(10, 60_000), (req: AuthedRequest, res) => {
    const parsed = passwordChangeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }
    const user = req.user!;
    if (!verifyPassword(parsed.data.currentPassword, user.passwordHash, user.passwordSalt)) {
      res.status(403).json({ error: 'Current password is incorrect.' });
      return;
    }
    store.updateUserPassword(user.id, parsed.data.newPassword);
    store.addLog('info', 'password_changed', `Password changed for ${user.email}.`, user.id);
    res.json({ message: 'Password updated successfully.' });
  });

  app.get('/api/v1/account/settings', requireAuth, (req: AuthedRequest, res) => {
    res.json(store.getSettings(req.user!.id));
  });

  app.patch('/api/v1/account/settings', requireAuth, (req: AuthedRequest, res) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }
    const updated = store.updateSettings(req.user!.id, parsed.data);
    res.json(updated);
  });

  app.get('/api/v1/account/export', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const records = store.getAllAnalysesForUser(user.id);
    res.json({
      exportedAt: new Date().toISOString(),
      account: store.toUserProfile(user),
      settings: store.getSettings(user.id),
      analyses: records,
    });
  });

  app.delete('/api/v1/account', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const parsed = z.object({ password: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Password confirmation is required to delete your account.' });
      return;
    }
    if (!verifyPassword(parsed.data.password, user.passwordHash, user.passwordSalt)) {
      res.status(403).json({ error: 'Incorrect password.' });
      return;
    }
    store.deleteUser(user.id);
    store.addLog('warn', 'account_deleted', `Account deleted (${user.email}).`);
    res.json({ message: 'Account and associated records deleted permanently.' });
  });

  // --- Notifications (real recent events scoped to the user) ---
  app.get('/api/v1/notifications', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const recentAnalyses = store.getAllAnalysesForUser(user.id).slice(0, 4);
    const active = mlEngine.getActiveVersion();
    const items: NotificationItem[] = [
      ...recentAnalyses.map((a) => ({
        id: `n-${a.id}`,
        title: `Analyzed: ${a.mood} (${Math.round(a.moodConfidence * 100)}%)`,
        description: a.text.length > 72 ? `${a.text.slice(0, 72)}...` : a.text,
        createdAt: a.createdAt,
        type: 'analysis' as const,
      })),
      {
        id: `n-model-${active.version}`,
        title: `Active model ${active.version}`,
        description: `${active.datasetSize} labeled examples · ${(active.metrics.mood.accuracy * 100).toFixed(1)}% held-out mood accuracy.`,
        createdAt: active.createdAt,
        type: 'model',
      },
    ];
    res.json(items.slice(0, 6));
  });

  // --- Analysis Endpoints ---
  app.post(
    '/api/v1/analysis',
    requireAuth,
    createRateLimiter(60, 60_000),
    async (req: AuthedRequest, res) => {
      const parsed = analyzeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }

      const user = req.user!;
      const mlPrediction = mlEngine.predict(parsed.data.text);
      let deepInsights = undefined;

      if (parsed.data.mode === 'deep') {
        try {
          deepInsights = await runDeepContextualAnalysis(parsed.data.text, mlPrediction);
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Deep contextual analysis failed.';
          store.addLog('error', 'deep_analysis_error', message, user.id);
          res.status(502).json({
            error: message,
            mlFallbackAvailable: true,
          });
          return;
        }
      }

      const record: AnalysisRecord = {
        ...mlPrediction,
        deepInsights,
        id: crypto.randomUUID(),
        userId: user.id,
        text: parsed.data.text,
        mode: parsed.data.mode,
        isFavorite: false,
        shareToken: null,
        isShared: false,
        sourceLabel: parsed.data.sourceLabel || (parsed.data.mode === 'deep' ? 'Deep Analysis' : 'Single Analysis'),
        createdAt: new Date().toISOString(),
      };

      const settings = store.getSettings(user.id);
      if (parsed.data.save && settings.saveHistoryByDefault !== false) {
        store.insertAnalysis(record);
      }

      store.addLog(
        'info',
        'analysis_completed',
        `${parsed.data.mode.toUpperCase()} analysis -> ${record.mood}/${record.sentiment}`,
        user.id
      );
      res.status(201).json(record);
    }
  );

  app.post(
    '/api/v1/analysis/bulk',
    requireAuth,
    createRateLimiter(20, 60_000),
    (req: AuthedRequest, res) => {
      const parsed = bulkSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const user = req.user!;
      const results: AnalysisRecord[] = parsed.data.items.map((text) => {
        const pred = mlEngine.predict(text);
        const rec: AnalysisRecord = {
          ...pred,
          id: crypto.randomUUID(),
          userId: user.id,
          text,
          mode: 'ml',
          isFavorite: false,
          shareToken: null,
          isShared: false,
          sourceLabel: parsed.data.sourceLabel || 'Bulk Upload',
          createdAt: new Date().toISOString(),
        };
        if (parsed.data.saveToHistory) {
          store.insertAnalysis(rec);
        }
        return rec;
      });

      const moodCounts: Record<string, number> = {};
      const sentimentCounts: Record<string, number> = {};
      let confSum = 0;
      for (const r of results) {
        moodCounts[r.mood] = (moodCounts[r.mood] || 0) + 1;
        sentimentCounts[r.sentiment] = (sentimentCounts[r.sentiment] || 0) + 1;
        confSum += r.moodConfidence;
      }

      store.addLog(
        'info',
        'bulk_analysis_completed',
        `Processed ${results.length} sentences (saved=${parsed.data.saveToHistory}).`,
        user.id
      );

      res.json({
        count: results.length,
        avgConfidence: results.length ? Number((confSum / results.length).toFixed(4)) : 0,
        moodCounts,
        sentimentCounts,
        results,
      });
    }
  );

  app.post('/api/v1/analysis/compare', requireAuth, createRateLimiter(40, 60_000), (req: AuthedRequest, res) => {
    const parsed = compareSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }
    const a = mlEngine.predict(parsed.data.textA);
    const b = mlEngine.predict(parsed.data.textB);

    const kwA = new Set(a.keywords.map((k) => k.term.toLowerCase()));
    const kwB = new Set(b.keywords.map((k) => k.term.toLowerCase()));
    const sharedKeywords = Array.from(kwA).filter((k) => kwB.has(k));
    const uniqueToA = Array.from(kwA).filter((k) => !kwB.has(k));
    const uniqueToB = Array.from(kwB).filter((k) => !kwA.has(k));

    res.json({
      textA: parsed.data.textA,
      textB: parsed.data.textB,
      analysisA: a,
      analysisB: b,
      diff: {
        moodChanged: a.mood !== b.mood,
        sentimentChanged: a.sentiment !== b.sentiment,
        emotionChanged: a.emotion !== b.emotion,
        intentChanged: a.intent !== b.intent,
        confidenceDelta: Number((b.moodConfidence - a.moodConfidence).toFixed(4)),
        wordCountDelta: b.statistics.wordCount - a.statistics.wordCount,
        readabilityDelta: Number((b.statistics.readabilityGrade - a.statistics.readabilityGrade).toFixed(1)),
        sharedKeywords,
        uniqueToA,
        uniqueToB,
      },
    });
  });

  // --- Face Emotion Detection (Real Gemini Multimodal Vision) ---
  app.post(
    '/api/v1/analysis/face-emotion',
    requireAuth,
    createRateLimiter(20, 60_000),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          imageBase64: z.string().min(100, 'Image payload is empty or invalid.').max(6_500_000, 'Image must be under 4.5 MB.'),
          mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).default('image/jpeg'),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }

      const cleanBase64 = parsed.data.imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
      try {
        const result = await analyzeFaceEmotion(cleanBase64, parsed.data.mimeType);
        mysqlService.saveFaceEmotionResult(req.user!.id, result);
        store.addLog(
          'info',
          'face_emotion_analyzed',
          `Face emotion -> ${result.faceDetected ? `${result.dominantMood} (${Math.round(result.confidence * 100)}%)` : 'No face detected'}.`,
          req.user!.id
        );
        res.json(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Face emotion detection failed.';
        store.addLog('error', 'face_emotion_error', message, req.user!.id);
        res.status(502).json({ error: message });
      }
    }
  );

  // --- Voice-to-Text Transcription (Real Gemini v1beta gemini-3.5-transcribe) ---
  app.post(
    '/api/v1/analysis/voice-transcribe',
    requireAuth,
    createRateLimiter(20, 60_000),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          audioBase64: z.string().min(64, 'Audio clip is empty or invalid.').max(7_000_000, 'Audio clip must be under 5 MB.'),
          mimeType: z.string().trim().min(5).max(60),
          languageHint: z.string().trim().max(40).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }

      const normalizedMime = parsed.data.mimeType.split(';')[0].trim().toLowerCase();
      const allowedAudio = new Set([
        'audio/webm',
        'audio/mp3',
        'audio/mpeg',
        'audio/wav',
        'audio/x-wav',
        'audio/ogg',
        'audio/mp4',
        'audio/m4a',
        'audio/aac',
      ]);
      if (!allowedAudio.has(normalizedMime)) {
        res.status(400).json({ error: `Unsupported audio format: ${normalizedMime}.` });
        return;
      }

      const cleanBase64 = parsed.data.audioBase64.replace(/^data:audio\/[^;]+;base64,/, '');
      try {
        const result = await transcribeAudioClip(
          cleanBase64,
          normalizedMime,
          parsed.data.languageHint
        );
        mysqlService.saveVoiceTranscription(req.user!.id, result, normalizedMime);
        store.addLog(
          'info',
          'voice_transcribed',
          `Transcribed audio (${normalizedMime}, ${result.transcript.length} chars).`,
          req.user!.id
        );
        res.json(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Voice transcription failed.';
        store.addLog('error', 'voice_transcribe_error', message, req.user!.id);
        res.status(502).json({ error: message });
      }
    }
  );

  // --- Tone Transformer (Gemini when configured, honest Rule-Based Refiner offline, ML-scored) ---
  app.post(
    '/api/v1/analysis/rewrite',
    requireAuth,
    createRateLimiter(25, 60_000),
    async (req: AuthedRequest, res) => {
      const parsed = z
        .object({
          text: z.string().trim().min(3, 'Enter at least 3 characters.').max(1500),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }

      const originalText = parsed.data.text;
      const originalPrediction = mlEngine.predict(originalText);

      let engine: 'Gemini Tone Studio' | 'Rule-Based Refiner' = 'Gemini Tone Studio';
      let rawVariations: ToneRewriteVariation[] = [];

      try {
        if (!isGeminiConfigured()) {
          throw new Error('GEMINI_NOT_CONFIGURED');
        }
        rawVariations = await rewriteToneVariationsWithGemini(originalText);
      } catch {
        engine = 'Rule-Based Refiner';
        const cleaned = originalText.replace(/\s+/g, ' ').replace(/!+/g, '.').trim();
        const base = cleaned.endsWith('.') || cleaned.endsWith('?') ? cleaned.slice(0, -1) : cleaned;
        const lowerStart = base.charAt(0).toLowerCase() + base.slice(1);
        const capStart = base.charAt(0).toUpperCase() + base.slice(1);
        rawVariations = [
          {
            tone: 'Professional',
            description: 'Polished and business-ready framing',
            text: `Thank you for your attention regarding this matter: ${capStart}. Please let us know the recommended next steps.`,
          },
          {
            tone: 'Friendly',
            description: 'Warm, approachable everyday phrasing',
            text: `Hey there! Just wanted to share a quick note — ${lowerStart}. Hope your day is going great!`,
          },
          {
            tone: 'Empathetic',
            description: 'Supportive and considerate tone',
            text: `I truly appreciate your perspective on this. ${capStart}, and I am happy to work together to make things smoother.`,
          },
          {
            tone: 'Confident',
            description: 'Clear, decisive statement of action',
            text: `${capStart}. We are committed to moving forward decisively and delivering strong results.`,
          },
          {
            tone: 'Concise',
            description: 'Shortened direct takeaway',
            text: `${capStart.split(/\s+/).slice(0, 14).join(' ')}.`,
          },
          {
            tone: 'Academic',
            description: 'Objective, formal scholarly style',
            text: `It may be observed that ${lowerStart}; further evaluation is warranted to establish broader implications.`,
          },
        ];
      }

      const scored = rawVariations.map((v) => ({
        ...v,
        analysis: mlEngine.predict(v.text),
      }));

      store.addLog(
        'info',
        'tone_rewrite_generated',
        `Generated ${scored.length} tone variations via ${engine}.`,
        req.user!.id
      );

      res.json({
        originalText,
        originalAnalysis: originalPrediction,
        engine,
        variations: scored,
      });
    }
  );

  // --- History & Favorites (strictly user-scoped) ---
  app.get('/api/v1/history', requireAuth, (req: AuthedRequest, res) => {
    const result = store.queryAnalyses({
      userId: req.user!.id,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      mood: typeof req.query.mood === 'string' ? req.query.mood : undefined,
      sentiment: typeof req.query.sentiment === 'string' ? req.query.sentiment : undefined,
      intent: typeof req.query.intent === 'string' ? req.query.intent : undefined,
      favoritesOnly: req.query.favorites === 'true',
      page: Number(req.query.page) || 1,
      pageSize: Number(req.query.pageSize) || 12,
    });
    res.json(result);
  });

  app.get('/api/v1/history/:id', requireAuth, (req: AuthedRequest, res) => {
    const rec = store.getAnalysisByIdForUser(String(req.params.id), req.user!.id);
    if (!rec) {
      res.status(404).json({ error: 'Analysis record not found.' });
      return;
    }
    res.json(rec);
  });

  app.post('/api/v1/history/:id/favorite', requireAuth, (req: AuthedRequest, res) => {
    const updated = store.toggleFavorite(String(req.params.id), req.user!.id);
    if (!updated) {
      res.status(404).json({ error: 'Analysis record not found.' });
      return;
    }
    res.json(updated);
  });

  app.post('/api/v1/history/:id/share', requireAuth, (req: AuthedRequest, res) => {
    const parsed = z.object({ enable: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Specify enable as true or false.' });
      return;
    }
    const updated = store.setShareState(String(req.params.id), req.user!.id, parsed.data.enable);
    if (!updated) {
      res.status(404).json({ error: 'Analysis record not found.' });
      return;
    }
    store.addLog(
      'info',
      parsed.data.enable ? 'report_shared' : 'report_unshared',
      `Record ${updated.id.slice(0, 8)} share=${parsed.data.enable}.`,
      req.user!.id
    );
    res.json(updated);
  });

  app.delete('/api/v1/history/:id', requireAuth, (req: AuthedRequest, res) => {
    const ok = store.deleteAnalysis(String(req.params.id), req.user!.id);
    if (!ok) {
      res.status(404).json({ error: 'Analysis record not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  // --- Analytics ---
  app.get('/api/v1/analytics', requireAuth, (req: AuthedRequest, res) => {
    res.json(store.computeAnalyticsForUser(req.user!.id));
  });

  // --- Model Insights & Live Retraining ---
  app.get('/api/v1/models/active', requireAuth, (_req, res) => {
    res.json({
      active: mlEngine.getActiveVersion(),
      registry: mlEngine.getRegistry(),
      deepAnalysisAvailable: isGeminiConfigured(),
    });
  });

  app.get('/api/v1/models/dataset', requireAuth, (_req, res) => {
    res.json(store.getTrainingExamples());
  });

  app.post('/api/v1/models/dataset', requireAuth, (req: AuthedRequest, res) => {
    const parsed = trainingExampleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }
    const added = store.addTrainingExample({
      text: parsed.data.text,
      mood: parsed.data.mood as (typeof MOOD_LABELS)[number],
      sentiment: parsed.data.sentiment as (typeof SENTIMENT_LABELS)[number],
      emotion: parsed.data.emotion as (typeof EMOTION_LABELS)[number],
      intent: parsed.data.intent as (typeof INTENT_LABELS)[number],
      source: parsed.data.source ?? 'user_custom',
      reviewed: parsed.data.reviewed ?? true,
    });
    store.addLog('info', 'training_example_added', `Added example ${added.id} (${added.mood}).`, req.user!.id);
    res.status(201).json(added);
  });

  app.patch('/api/v1/models/dataset/:id', requireAuth, (req: AuthedRequest, res) => {
    const parsed = trainingExampleSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }
    const updated = store.updateTrainingExample(String(req.params.id), {
      ...(parsed.data.text !== undefined ? { text: parsed.data.text } : {}),
      ...(parsed.data.mood !== undefined ? { mood: parsed.data.mood as (typeof MOOD_LABELS)[number] } : {}),
      ...(parsed.data.sentiment !== undefined
        ? { sentiment: parsed.data.sentiment as (typeof SENTIMENT_LABELS)[number] }
        : {}),
      ...(parsed.data.emotion !== undefined
        ? { emotion: parsed.data.emotion as (typeof EMOTION_LABELS)[number] }
        : {}),
      ...(parsed.data.intent !== undefined ? { intent: parsed.data.intent as (typeof INTENT_LABELS)[number] } : {}),
      ...(parsed.data.reviewed !== undefined ? { reviewed: parsed.data.reviewed } : {}),
    });
    if (!updated) {
      res.status(404).json({ error: 'Training example not found.' });
      return;
    }
    res.json(updated);
  });

  app.delete('/api/v1/models/dataset/:id', requireAuth, (req: AuthedRequest, res) => {
    const ok = store.deleteTrainingExample(String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Training example not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.post('/api/v1/models/retrain', requireAuth, createRateLimiter(6, 60_000), (req: AuthedRequest, res) => {
    const parsed = retrainSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: formatZodError(parsed.error) });
      return;
    }
    try {
      const examples = store.getTrainingExamples();
      const newVersion = mlEngine.train(
        examples,
        parsed.data.notes || `Retrained by ${req.user!.email} on ${examples.length} examples`
      );
      mysqlService.saveModelVersion(newVersion);
      store.addLog(
        'info',
        'model_retrained',
        `Trained ${newVersion.version} (mood acc ${(newVersion.metrics.mood.accuracy * 100).toFixed(1)}%).`,
        req.user!.id
      );
      res.json({
        active: newVersion,
        registry: mlEngine.getRegistry(),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Model retraining failed.' });
    }
  });

  // --- Admin-only Endpoints (never expose private user sentence texts!) ---
  app.get('/api/v1/admin/overview', requireAdmin, (_req, res) => {
    const users: UserProfile[] = store.listUsers();
    res.json({
      usage: store.getSystemUsageStats(),
      users,
      activeModel: mlEngine.getActiveVersion(),
      registry: mlEngine.getRegistry(),
      logs: store.getLogs(50),
      health: {
        uptimeSeconds: Math.round(process.uptime()),
        nodeVersion: process.version,
        memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        modelLoaded: mlEngine.isReady(),
        deepAnalysisConfigured: isGeminiConfigured(),
      },
    });
  });

  app.patch('/api/v1/admin/users/:id/status', requireAdmin, (req: AuthedRequest, res) => {
    const targetId = String(req.params.id);
    if (targetId === req.user!.id) {
      res.status(400).json({ error: 'You cannot suspend your own administrator account.' });
      return;
    }
    const parsed = z.object({ status: z.enum(['active', 'suspended']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const updated = store.setUserStatus(targetId, parsed.data.status);
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    store.addLog(
      'warn',
      'admin_user_status',
      `Set ${updated.email} status to ${parsed.data.status}.`,
      req.user!.id
    );
    res.json(store.toUserProfile(updated));
  });

  // Catch-all for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Mount Vite in dev or serve built assets in prod
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(503).send('Application build not found. Run npm run build first.');
      }
    });
  }

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    store.addLog('error', 'unhandled_server_error', err.message || 'Internal error');
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sentence Analysis AI server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
