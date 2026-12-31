import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AnalysisRecord,
  AnalyticsSummary,
  MoodLabel,
  SentimentLabel,
  StructuredLogEntry,
  TrainingExample,
  UserProfile,
  UserRole,
  UserSettings,
} from '../shared/types.ts';
import { buildInitialTrainingExamples } from './ml/dataset.ts';

export interface StoredUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  status: 'active' | 'suspended';
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface StoreMirror {
  onUserCreated(user: StoredUser, settings: UserSettings): void;
  onUserUpdated(user: StoredUser): void;
  onUserDeleted(userId: string): void;
  onSettingsUpdated(userId: string, settings: UserSettings): void;
  onAnalysisInserted(record: AnalysisRecord): void;
  onFavoriteToggled(userId: string, analysisId: string, isFavorite: boolean): void;
  onShareUpdated(userId: string, analysisId: string, isShared: boolean, shareToken: string | null): void;
  onAnalysisDeleted(userId: string, analysisId: string): void;
  onTrainingUpserted(ex: TrainingExample): void;
  onTrainingDeleted(id: string): void;
  onLogAdded(entry: StructuredLogEntry): void;
}

interface StoreData {
  users: StoredUser[];
  userSettings: Record<string, UserSettings>;
  analyses: AnalysisRecord[];
  trainingExamples: TrainingExample[];
  logs: StructuredLogEntry[];
  adminClaimed: boolean;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

// Session signing key from environment or cryptographic random fallback in memory
const JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16
    ? process.env.JWT_SECRET
    : crypto.randomBytes(32).toString('hex');

const DEFAULT_SETTINGS: UserSettings = {
  theme: 'dark',
  defaultMode: 'ml',
  saveHistoryByDefault: true,
  emailNotifications: false,
};

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const pad = 4 - (input.length % 4);
  const padded = input + (pad < 4 ? '='.repeat(pad) : '');
  return Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8');
}

export function signJwt(user: Pick<StoredUser, 'id' | 'email' | 'role'>, expiresInSec = 60 * 60 * 24): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      role: user.role,
      iat: now,
      exp: now + expiresInSec,
    } satisfies JwtPayload)
  );
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest();
  return `${header}.${payload}.${base64UrlEncode(sig)}`;
}

export function verifyJwt(token: string): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, payload, signature] = parts;
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest()
    );
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(payload)) as JwtPayload;
    if (!decoded.sub || typeof decoded.exp !== 'number') return null;
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export class RelationalStore {
  private data: StoreData;
  private mirror: StoreMirror | null = null;

  constructor() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    this.data = this.load();
  }

  public setMirror(mirror: StoreMirror | null): void {
    this.mirror = mirror;
  }

  public hydrateFromExternal(snapshot: {
    users: StoredUser[];
    userSettings: Record<string, UserSettings>;
    analyses: AnalysisRecord[];
    trainingExamples: TrainingExample[];
    logs: StructuredLogEntry[];
  }): void {
    this.data.users = snapshot.users;
    this.data.userSettings = snapshot.userSettings;
    this.data.analyses = snapshot.analyses;
    if (snapshot.trainingExamples.length >= 18) {
      this.data.trainingExamples = snapshot.trainingExamples;
    }
    this.data.logs = snapshot.logs;
    this.data.adminClaimed = snapshot.users.some((u) => u.role === 'admin');
  }

  private load(): StoreData {
    if (fs.existsSync(STORE_PATH)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8')) as Partial<StoreData>;
        return {
          users: Array.isArray(parsed.users) ? parsed.users : [],
          userSettings: parsed.userSettings && typeof parsed.userSettings === 'object' ? parsed.userSettings : {},
          analyses: Array.isArray(parsed.analyses) ? parsed.analyses : [],
          trainingExamples:
            Array.isArray(parsed.trainingExamples) && parsed.trainingExamples.length >= 18
              ? parsed.trainingExamples
              : buildInitialTrainingExamples(),
          logs: Array.isArray(parsed.logs) ? parsed.logs : [],
          adminClaimed: Boolean(parsed.adminClaimed),
        };
      } catch {
        // Recover cleanly with fresh store if corrupted
      }
    }

    const initial: StoreData = {
      users: [],
      userSettings: {},
      analyses: [],
      trainingExamples: buildInitialTrainingExamples(),
      logs: [],
      adminClaimed: false,
    };
    this.save(initial);
    return initial;
  }

  private save(snapshot: StoreData = this.data): void {
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf-8');
    fs.renameSync(tmp, STORE_PATH);
  }

  public addLog(level: 'info' | 'warn' | 'error', event: string, details: string, userId?: string): void {
    const entry: StructuredLogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      level,
      event,
      details,
      userId,
    };
    this.data.logs.unshift(entry);
    if (this.data.logs.length > 300) {
      this.data.logs = this.data.logs.slice(0, 300);
    }
    this.save();
    this.mirror?.onLogAdded(entry);
  }

  public getLogs(limit = 60): StructuredLogEntry[] {
    return this.data.logs.slice(0, limit);
  }

  // --- Users & Admin Claim ---
  public hasAdmin(): boolean {
    return this.data.adminClaimed || this.data.users.some((u) => u.role === 'admin');
  }

  public findUserByEmail(email: string): StoredUser | undefined {
    const normalized = email.trim().toLowerCase();
    return this.data.users.find((u) => u.email.toLowerCase() === normalized);
  }

  public findUserById(id: string): StoredUser | undefined {
    return this.data.users.find((u) => u.id === id);
  }

  public toUserProfile(u: StoredUser): UserProfile {
    const count = this.data.analyses.filter((a) => a.userId === u.id).length;
    return {
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      status: u.status,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
      analysisCount: count,
    };
  }

  public listUsers(): UserProfile[] {
    return this.data.users.map((u) => this.toUserProfile(u));
  }

  public createUser(params: { email: string; name: string; password: string; role?: UserRole }): StoredUser {
    const normalizedEmail = params.email.trim().toLowerCase();
    if (this.findUserByEmail(normalizedEmail)) {
      throw new Error('EMAIL_EXISTS');
    }
    const { hash, salt } = hashPassword(params.password);
    const user: StoredUser = {
      id: crypto.randomUUID(),
      email: normalizedEmail,
      name: params.name.trim(),
      role: params.role ?? 'user',
      status: 'active',
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };
    this.data.users.push(user);
    const initialSettings: UserSettings = { ...DEFAULT_SETTINGS };
    this.data.userSettings[user.id] = initialSettings;
    if (user.role === 'admin') {
      this.data.adminClaimed = true;
    }
    this.save();
    this.mirror?.onUserCreated(user, initialSettings);
    return user;
  }

  public updateUserLastLogin(userId: string): void {
    const u = this.findUserById(userId);
    if (!u) return;
    u.lastLoginAt = new Date().toISOString();
    this.save();
    this.mirror?.onUserUpdated(u);
  }

  public updateUserProfile(userId: string, name: string): StoredUser | null {
    const u = this.findUserById(userId);
    if (!u) return null;
    u.name = name.trim();
    this.save();
    this.mirror?.onUserUpdated(u);
    return u;
  }

  public updateUserPassword(userId: string, newPassword: string): boolean {
    const u = this.findUserById(userId);
    if (!u) return false;
    const { hash, salt } = hashPassword(newPassword);
    u.passwordHash = hash;
    u.passwordSalt = salt;
    this.save();
    this.mirror?.onUserUpdated(u);
    return true;
  }

  public promoteToAdmin(userId: string): StoredUser | null {
    const u = this.findUserById(userId);
    if (!u) return null;
    u.role = 'admin';
    this.data.adminClaimed = true;
    this.save();
    this.mirror?.onUserUpdated(u);
    return u;
  }

  public setUserStatus(userId: string, status: 'active' | 'suspended'): StoredUser | null {
    const u = this.findUserById(userId);
    if (!u) return null;
    u.status = status;
    this.save();
    this.mirror?.onUserUpdated(u);
    return u;
  }

  public deleteUser(userId: string): boolean {
    const idx = this.data.users.findIndex((u) => u.id === userId);
    if (idx === -1) return false;
    this.data.users.splice(idx, 1);
    delete this.data.userSettings[userId];
    this.data.analyses = this.data.analyses.filter((a) => a.userId !== userId);
    this.save();
    this.mirror?.onUserDeleted(userId);
    return true;
  }

  // --- Settings ---
  public getSettings(userId: string): UserSettings {
    return { ...DEFAULT_SETTINGS, ...(this.data.userSettings[userId] || {}) };
  }

  public updateSettings(userId: string, patch: Partial<UserSettings>): UserSettings {
    const merged: UserSettings = { ...this.getSettings(userId), ...patch };
    this.data.userSettings[userId] = merged;
    this.save();
    this.mirror?.onSettingsUpdated(userId, merged);
    return merged;
  }

  // --- Analyses (strict per-user isolation) ---
  public insertAnalysis(record: AnalysisRecord): AnalysisRecord {
    this.data.analyses.unshift(record);
    this.save();
    this.mirror?.onAnalysisInserted(record);
    return record;
  }

  public getAnalysisByIdForUser(id: string, userId: string): AnalysisRecord | null {
    return this.data.analyses.find((a) => a.id === id && a.userId === userId) || null;
  }

  public getSharedAnalysis(shareToken: string): AnalysisRecord | null {
    return (
      this.data.analyses.find((a) => a.isShared && a.shareToken === shareToken) || null
    );
  }

  public queryAnalyses(params: {
    userId: string;
    search?: string;
    mood?: string;
    sentiment?: string;
    intent?: string;
    favoritesOnly?: boolean;
    page?: number;
    pageSize?: number;
  }): { items: AnalysisRecord[]; total: number; page: number; pageSize: number; totalPages: number } {
    const page = Math.max(1, params.page || 1);
    const pageSize = Math.min(50, Math.max(1, params.pageSize || 12));
    const q = (params.search || '').trim().toLowerCase();

    let filtered = this.data.analyses.filter((a) => a.userId === params.userId);
    if (params.favoritesOnly) filtered = filtered.filter((a) => a.isFavorite);
    if (params.mood && params.mood !== 'all') filtered = filtered.filter((a) => a.mood === params.mood);
    if (params.sentiment && params.sentiment !== 'all') filtered = filtered.filter((a) => a.sentiment === params.sentiment);
    if (params.intent && params.intent !== 'all') filtered = filtered.filter((a) => a.intent === params.intent);
    if (q) {
      filtered = filtered.filter(
        (a) =>
          a.text.toLowerCase().includes(q) ||
          a.mood.toLowerCase().includes(q) ||
          a.intent.toLowerCase().includes(q) ||
          a.keywords.some((k) => k.term.toLowerCase().includes(q))
      );
    }

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return {
      items: filtered.slice(start, start + pageSize),
      total,
      page: safePage,
      pageSize,
      totalPages,
    };
  }

  public getAllAnalysesForUser(userId: string): AnalysisRecord[] {
    return this.data.analyses.filter((a) => a.userId === userId);
  }

  public toggleFavorite(id: string, userId: string): AnalysisRecord | null {
    const rec = this.getAnalysisByIdForUser(id, userId);
    if (!rec) return null;
    rec.isFavorite = !rec.isFavorite;
    this.save();
    this.mirror?.onFavoriteToggled(userId, id, rec.isFavorite);
    return rec;
  }

  public setShareState(id: string, userId: string, enable: boolean): AnalysisRecord | null {
    const rec = this.getAnalysisByIdForUser(id, userId);
    if (!rec) return null;
    if (enable) {
      rec.isShared = true;
      if (!rec.shareToken) {
        rec.shareToken = crypto.randomBytes(16).toString('hex');
      }
    } else {
      rec.isShared = false;
      rec.shareToken = null;
    }
    this.save();
    this.mirror?.onShareUpdated(userId, id, rec.isShared, rec.shareToken);
    return rec;
  }

  public deleteAnalysis(id: string, userId: string): boolean {
    const idx = this.data.analyses.findIndex((a) => a.id === id && a.userId === userId);
    if (idx === -1) return false;
    this.data.analyses.splice(idx, 1);
    this.save();
    this.mirror?.onAnalysisDeleted(userId, id);
    return true;
  }

  // --- Analytics (computed live from actual user records) ---
  public computeAnalyticsForUser(userId: string): AnalyticsSummary {
    const rows = this.getAllAnalysesForUser(userId);
    const totalAnalyses = rows.length;
    const favoritesCount = rows.filter((r) => r.isFavorite).length;
    const sharedCount = rows.filter((r) => r.isShared).length;

    const moodCounts = new Map<string, number>();
    const sentimentCounts = new Map<string, number>();
    const emotionCounts = new Map<string, number>();
    const intentCounts = new Map<string, number>();
    const modeCounts = new Map<'ml' | 'deep', number>([
      ['ml', 0],
      ['deep', 0],
    ]);
    const kwStats = new Map<string, { count: number; totalScore: number }>();

    const buckets = [
      { bucket: '0–40%', min: 0, max: 0.4, count: 0 },
      { bucket: '40–60%', min: 0.4, max: 0.6, count: 0 },
      { bucket: '60–80%', min: 0.6, max: 0.8, count: 0 },
      { bucket: '80–100%', min: 0.8, max: 1.01, count: 0 },
    ];

    let sumConf = 0;
    for (const r of rows) {
      moodCounts.set(r.mood, (moodCounts.get(r.mood) || 0) + 1);
      sentimentCounts.set(r.sentiment, (sentimentCounts.get(r.sentiment) || 0) + 1);
      emotionCounts.set(r.emotion, (emotionCounts.get(r.emotion) || 0) + 1);
      intentCounts.set(r.intent, (intentCounts.get(r.intent) || 0) + 1);
      modeCounts.set(r.mode, (modeCounts.get(r.mode) || 0) + 1);
      sumConf += r.moodConfidence;

      const b = buckets.find((x) => r.moodConfidence >= x.min && r.moodConfidence < x.max);
      if (b) b.count++;

      for (const kw of r.keywords) {
        const entry = kwStats.get(kw.term) || { count: 0, totalScore: 0 };
        entry.count += 1;
        entry.totalScore += kw.tfidfScore;
        kwStats.set(kw.term, entry);
      }
    }

    const toSortedList = (m: Map<string, number>) =>
      Array.from(m.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count);

    const moodDistribution = toSortedList(moodCounts);
    const sentimentDistribution = toSortedList(sentimentCounts);
    const emotionDistribution = toSortedList(emotionCounts);
    const intentDistribution = toSortedList(intentCounts);

    // 14-day timeline ending today
    const dayCounts = new Map<string, number>();
    const today = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      dayCounts.set(key, 0);
    }
    for (const r of rows) {
      const key = r.createdAt.slice(0, 10);
      if (dayCounts.has(key)) {
        dayCounts.set(key, (dayCounts.get(key) || 0) + 1);
      }
    }
    const activityTimeline = Array.from(dayCounts.entries()).map(([date, count]) => ({
      date,
      count,
    }));

    const topKeywords = Array.from(kwStats.entries())
      .map(([term, st]) => ({
        term,
        count: st.count,
        avgScore: Number((st.totalScore / st.count).toFixed(3)),
      }))
      .sort((a, b) => b.count - a.count || b.avgScore - a.avgScore)
      .slice(0, 15);

    return {
      totalAnalyses,
      favoritesCount,
      sharedCount,
      avgMoodConfidence: totalAnalyses ? Number((sumConf / totalAnalyses).toFixed(4)) : 0,
      dominantMood: (moodDistribution[0]?.label as MoodLabel) || null,
      dominantSentiment: (sentimentDistribution[0]?.label as SentimentLabel) || null,
      moodDistribution,
      sentimentDistribution,
      emotionDistribution,
      intentDistribution,
      activityTimeline,
      confidenceHistogram: buckets.map(({ bucket, count }) => ({ bucket, count })),
      modeBreakdown: [
        { mode: 'ml', count: modeCounts.get('ml') || 0 },
        { mode: 'deep', count: modeCounts.get('deep') || 0 },
      ],
      topKeywords,
    };
  }

  public getSystemUsageStats(): {
    totalUsers: number;
    activeUsers: number;
    totalAnalyses: number;
    sharedReports: number;
    trainingExamples: number;
    recentAnalyses24h: number;
  } {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return {
      totalUsers: this.data.users.length,
      activeUsers: this.data.users.filter((u) => u.status === 'active').length,
      totalAnalyses: this.data.analyses.length,
      sharedReports: this.data.analyses.filter((a) => a.isShared).length,
      trainingExamples: this.data.trainingExamples.length,
      recentAnalyses24h: this.data.analyses.filter((a) => new Date(a.createdAt).getTime() >= cutoff)
        .length,
    };
  }

  // --- Training Corpus Management ---
  public getTrainingExamples(): TrainingExample[] {
    return this.data.trainingExamples;
  }

  public addTrainingExample(
    ex: Omit<TrainingExample, 'id' | 'updatedAt'>
  ): TrainingExample {
    const item: TrainingExample = {
      ...ex,
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      updatedAt: new Date().toISOString(),
    };
    this.data.trainingExamples.unshift(item);
    this.save();
    this.mirror?.onTrainingUpserted(item);
    return item;
  }

  public updateTrainingExample(
    id: string,
    patch: Partial<Omit<TrainingExample, 'id'>>
  ): TrainingExample | null {
    const item = this.data.trainingExamples.find((t) => t.id === id);
    if (!item) return null;
    Object.assign(item, patch, { updatedAt: new Date().toISOString() });
    this.save();
    this.mirror?.onTrainingUpserted(item);
    return item;
  }

  public deleteTrainingExample(id: string): boolean {
    const idx = this.data.trainingExamples.findIndex((t) => t.id === id);
    if (idx === -1) return false;
    this.data.trainingExamples.splice(idx, 1);
    this.save();
    this.mirror?.onTrainingDeleted(id);
    return true;
  }
}

export const store = new RelationalStore();
