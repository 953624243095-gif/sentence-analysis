import crypto from 'node:crypto';
import mysql, { type Pool, type RowDataPacket } from 'mysql2/promise';
import type {
  AnalysisRecord,
  FaceEmotionResult,
  ModelVersionRecord,
  StructuredLogEntry,
  TrainingExample,
  UserSettings,
  VoiceTranscriptionResult,
} from '../shared/types.ts';
import type { StoreMirror, StoredUser } from './store.ts';

function toMysqlDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id CHAR(36) NOT NULL,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(180) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    password_salt VARCHAR(64) NOT NULL,
    role ENUM('user','admin') NOT NULL DEFAULT 'user',
    status ENUM('active','suspended') NOT NULL DEFAULT 'active',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_login_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email),
    KEY idx_users_role_status (role, status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS user_logins (
    id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    user_name VARCHAR(100) NOT NULL,
    email VARCHAR(180) NOT NULL,
    login_method ENUM('password','register','guest') NOT NULL DEFAULT 'password',
    ip_address VARCHAR(64) NULL,
    user_agent VARCHAR(255) NULL,
    logged_in_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_user_logins_user_time (user_id, logged_in_at),
    KEY idx_user_logins_email (email),
    CONSTRAINT fk_user_logins_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS user_settings (
    user_id CHAR(36) NOT NULL,
    theme ENUM('light','dark','system') NOT NULL DEFAULT 'dark',
    default_mode ENUM('ml','deep') NOT NULL DEFAULT 'ml',
    save_history_by_default TINYINT(1) NOT NULL DEFAULT 1,
    email_notifications TINYINT(1) NOT NULL DEFAULT 0,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_user_settings_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS model_versions (
    version VARCHAR(64) NOT NULL,
    algorithm VARCHAR(180) NOT NULL,
    dataset_size INT UNSIGNED NOT NULL,
    vocabulary_size INT UNSIGNED NOT NULL,
    mood_accuracy DECIMAL(5,4) NOT NULL,
    mood_macro_f1 DECIMAL(5,4) NOT NULL,
    sentiment_accuracy DECIMAL(5,4) NOT NULL,
    intent_accuracy DECIMAL(5,4) NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 0,
    notes VARCHAR(255) NULL,
    metrics_json JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (version),
    KEY idx_model_active (is_active, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS analysis_history (
    id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    input_text TEXT NOT NULL,
    mode ENUM('ml','deep') NOT NULL DEFAULT 'ml',
    mood ENUM('Happy','Sad','Angry','Excited','Fearful','Neutral') NOT NULL,
    mood_confidence DECIMAL(5,4) NOT NULL,
    sentiment ENUM('Positive','Negative','Neutral') NOT NULL,
    sentiment_confidence DECIMAL(5,4) NOT NULL,
    emotion ENUM('Joy','Sadness','Anger','Fear','Surprise','Disgust','Neutral') NOT NULL,
    emotion_confidence DECIMAL(5,4) NOT NULL,
    intent ENUM('Question','Request','Complaint','Appreciation','Suggestion','Statement','Command','Feedback') NOT NULL,
    intent_confidence DECIMAL(5,4) NOT NULL,
    word_count INT UNSIGNED NOT NULL,
    character_count INT UNSIGNED NOT NULL,
    sentence_count INT UNSIGNED NOT NULL,
    readability_grade DECIMAL(4,1) NOT NULL DEFAULT 0.0,
    explanation TEXT NOT NULL,
    probabilities_json JSON NOT NULL,
    keywords_json JSON NULL,
    statistics_json JSON NULL,
    deep_insights_json JSON NULL,
    model_version VARCHAR(64) NOT NULL,
    source_label VARCHAR(64) NULL,
    is_shared TINYINT(1) NOT NULL DEFAULT 0,
    share_token CHAR(32) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_analysis_share_token (share_token),
    KEY idx_analysis_user_created (user_id, created_at),
    CONSTRAINT fk_analysis_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS analysis_keywords (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    analysis_id CHAR(36) NOT NULL,
    term VARCHAR(80) NOT NULL,
    tfidf_score DECIMAL(6,4) NOT NULL,
    weight_contribution DECIMAL(7,4) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_keywords_analysis (analysis_id),
    CONSTRAINT fk_keywords_analysis FOREIGN KEY (analysis_id) REFERENCES analysis_history (id) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS saved_favorites (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id CHAR(36) NOT NULL,
    analysis_id CHAR(36) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_analysis_fav (user_id, analysis_id),
    CONSTRAINT fk_fav_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_fav_analysis FOREIGN KEY (analysis_id) REFERENCES analysis_history (id) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS face_emotion_logs (
    id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    face_detected TINYINT(1) NOT NULL DEFAULT 1,
    dominant_mood ENUM('Happy','Sad','Angry','Excited','Fearful','Neutral') NOT NULL,
    dominant_emotion ENUM('Joy','Sadness','Anger','Fear','Surprise','Disgust','Neutral') NOT NULL,
    sentiment ENUM('Positive','Negative','Neutral') NOT NULL,
    confidence DECIMAL(5,4) NOT NULL,
    energy_level ENUM('Low','Moderate','High') NOT NULL DEFAULT 'Moderate',
    summary TEXT NOT NULL,
    suggested_sentence TEXT NULL,
    facial_cues_json JSON NOT NULL,
    breakdown_json JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_face_user_created (user_id, created_at),
    CONSTRAINT fk_face_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS voice_transcriptions (
    id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    transcript TEXT NOT NULL,
    detected_language VARCHAR(64) NOT NULL DEFAULT 'Unknown',
    source_mime VARCHAR(64) NULL,
    char_count INT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_voice_user_created (user_id, created_at),
    CONSTRAINT fk_voice_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS usage_events (
    id CHAR(36) NOT NULL,
    user_id CHAR(36) NULL,
    level ENUM('info','warn','error') NOT NULL DEFAULT 'info',
    event_type VARCHAR(80) NOT NULL,
    details VARCHAR(500) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_events_user_created (user_id, created_at),
    CONSTRAINT fk_events_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS training_examples (
    id CHAR(36) NOT NULL,
    text VARCHAR(500) NOT NULL,
    mood ENUM('Happy','Sad','Angry','Excited','Fearful','Neutral') NOT NULL,
    sentiment ENUM('Positive','Negative','Neutral') NOT NULL,
    emotion ENUM('Joy','Sadness','Anger','Fear','Surprise','Disgust','Neutral') NOT NULL,
    intent ENUM('Question','Request','Complaint','Appreciation','Suggestion','Statement','Command','Feedback') NOT NULL,
    source ENUM('curated_baseline','review_queue','user_custom') NOT NULL DEFAULT 'user_custom',
    reviewed TINYINT(1) NOT NULL DEFAULT 0,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_training_mood_source (mood, source)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

export interface LoadedMySqlSnapshot {
  users: StoredUser[];
  userSettings: Record<string, UserSettings>;
  analyses: AnalysisRecord[];
  trainingExamples: TrainingExample[];
  logs: StructuredLogEntry[];
}

class SentimentMySqlService implements StoreMirror {
  private pool: Pool | null = null;
  private databaseName = 'sentiment';
  private connected = false;

  public isConnected(): boolean {
    return this.connected && this.pool !== null;
  }

  public getDatabaseName(): string {
    return this.databaseName;
  }

  private runSafe(label: string, fn: (pool: Pool) => Promise<void>): void {
    if (!this.pool || !this.connected) return;
    fn(this.pool).catch((err) => {
      console.error(`[MySQL:${this.databaseName}] ${label} failed:`, err instanceof Error ? err.message : err);
    });
  }

  public async connectAndBootstrap(seedExamples: TrainingExample[]): Promise<LoadedMySqlSnapshot | null> {
    const host = process.env.MYSQL_HOST || '127.0.0.1';
    const port = Number(process.env.MYSQL_PORT) || 3306;
    const database = process.env.MYSQL_DATABASE || 'sentiment';
    const user = process.env.MYSQL_USER || 'root';
    const password = process.env.MYSQL_PASSWORD ?? '';
    this.databaseName = database;

    try {
      const pool = mysql.createPool({
        host,
        port,
        user,
        password,
        database,
        waitForConnections: true,
        connectionLimit: 8,
        connectTimeout: 2500,
      });

      const conn = await pool.getConnection();
      try {
        await conn.ping();
        for (const ddl of SCHEMA_STATEMENTS) {
          await conn.query(ddl);
        }

        // Seed training_examples once if empty
        const [countRows] = await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM training_examples');
        const cnt = Number(countRows[0]?.cnt || 0);
        if (cnt === 0 && seedExamples.length > 0) {
          for (const ex of seedExamples) {
            await conn.execute(
              `INSERT IGNORE INTO training_examples (id, text, mood, sentiment, emotion, intent, source, reviewed)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [ex.id, ex.text, ex.mood, ex.sentiment, ex.emotion, ex.intent, ex.source, ex.reviewed ? 1 : 0]
            );
          }
        }
      } finally {
        conn.release();
      }

      this.pool = pool;
      this.connected = true;

      // Load existing snapshot so server memory mirrors `sentiment` database immediately
      const [userRows] = await pool.query<RowDataPacket[]>('SELECT * FROM users ORDER BY created_at ASC');
      const users: StoredUser[] = userRows.map((r) => ({
        id: String(r.id),
        email: String(r.email),
        name: String(r.name),
        role: r.role === 'admin' ? 'admin' : 'user',
        status: r.status === 'suspended' ? 'suspended' : 'active',
        passwordHash: String(r.password_hash),
        passwordSalt: String(r.password_salt),
        createdAt: new Date(r.created_at).toISOString(),
        lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : null,
      }));

      const [settingsRows] = await pool.query<RowDataPacket[]>('SELECT * FROM user_settings');
      const userSettings: Record<string, UserSettings> = {};
      for (const r of settingsRows) {
        userSettings[String(r.user_id)] = {
          theme: r.theme === 'light' || r.theme === 'system' ? r.theme : 'dark',
          defaultMode: r.default_mode === 'deep' ? 'deep' : 'ml',
          saveHistoryByDefault: Boolean(r.save_history_by_default),
          emailNotifications: Boolean(r.email_notifications),
        };
      }

      const [favRows] = await pool.query<RowDataPacket[]>('SELECT user_id, analysis_id FROM saved_favorites');
      const favSet = new Set(favRows.map((f) => `${String(f.user_id)}:${String(f.analysis_id)}`));

      const [analysisRows] = await pool.query<RowDataPacket[]>(
        'SELECT * FROM analysis_history ORDER BY created_at DESC LIMIT 2000'
      );
      const analyses: AnalysisRecord[] = analysisRows.map((r) => {
        const probs = safeJsonParse<Record<string, { label: string; probability: number }[]>>(
          r.probabilities_json,
          {}
        );
        return {
          id: String(r.id),
          userId: String(r.user_id),
          text: String(r.input_text),
          mode: r.mode === 'deep' ? 'deep' : 'ml',
          mood: r.mood,
          moodConfidence: Number(r.mood_confidence),
          moodProbabilities: probs.mood || [],
          sentiment: r.sentiment,
          sentimentConfidence: Number(r.sentiment_confidence),
          sentimentProbabilities: probs.sentiment || [],
          emotion: r.emotion,
          emotionConfidence: Number(r.emotion_confidence),
          emotionProbabilities: probs.emotion || [],
          intent: r.intent,
          intentConfidence: Number(r.intent_confidence),
          intentProbabilities: probs.intent || [],
          explanation: String(r.explanation || ''),
          keywords: safeJsonParse(r.keywords_json, []),
          statistics: safeJsonParse(r.statistics_json, {
            wordCount: Number(r.word_count || 0),
            characterCount: Number(r.character_count || 0),
            characterCountNoSpaces: Number(r.character_count || 0),
            sentenceCount: Number(r.sentence_count || 1),
            avgWordLength: 0,
            avgWordsPerSentence: 0,
            exclamationCount: 0,
            questionMarkCount: 0,
            uppercaseRatio: 0,
            readabilityGrade: Number(r.readability_grade || 0),
            hasNegation: false,
            negationTokens: [],
            intensifierTokens: [],
            lexicalDiversity: 0,
          }),
          modelVersion: String(r.model_version || 'baseline'),
          engineType: 'classical_ml',
          deepInsights: safeJsonParse(r.deep_insights_json, undefined),
          isFavorite: favSet.has(`${String(r.user_id)}:${String(r.id)}`),
          shareToken: r.share_token ? String(r.share_token) : null,
          isShared: Boolean(r.is_shared),
          sourceLabel: r.source_label ? String(r.source_label) : undefined,
          createdAt: new Date(r.created_at).toISOString(),
        };
      });

      const [trainRows] = await pool.query<RowDataPacket[]>(
        'SELECT * FROM training_examples ORDER BY updated_at DESC'
      );
      const trainingExamples: TrainingExample[] = trainRows.map((r) => ({
        id: String(r.id),
        text: String(r.text),
        mood: r.mood,
        sentiment: r.sentiment,
        emotion: r.emotion,
        intent: r.intent,
        source: r.source,
        reviewed: Boolean(r.reviewed),
        updatedAt: new Date(r.updated_at).toISOString(),
      }));

      const [logRows] = await pool.query<RowDataPacket[]>(
        'SELECT * FROM usage_events ORDER BY created_at DESC LIMIT 200'
      );
      const logs: StructuredLogEntry[] = logRows.map((r) => ({
        id: String(r.id),
        timestamp: new Date(r.created_at).toISOString(),
        level: r.level === 'warn' || r.level === 'error' ? r.level : 'info',
        event: String(r.event_type),
        details: String(r.details),
        userId: r.user_id ? String(r.user_id) : undefined,
      }));

      console.log(
        `[MySQL] Connected to database "${database}" on ${host}:${port} — loaded ${users.length} users, ${analyses.length} analyses, ${trainingExamples.length} training examples.`
      );
      return { users, userSettings, analyses, trainingExamples, logs };
    } catch {
      console.log(
        `[MySQL] Local XAMPP MySQL ("${database}" at ${host}:${port}) is not running in this environment — using built-in data/store.json fallback.`
      );
      this.pool = null;
      this.connected = false;
      return null;
    }
  }

  // --- Mirror writes ---
  onUserCreated(user: StoredUser, settings: UserSettings): void {
    this.runSafe('onUserCreated', async (pool) => {
      await pool.execute(
        `INSERT INTO users (id, name, email, password_hash, password_salt, role, status, created_at, last_login_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          user.id,
          user.name,
          user.email,
          user.passwordHash,
          user.passwordSalt,
          user.role,
          user.status,
          toMysqlDate(user.createdAt),
          toMysqlDate(user.lastLoginAt),
        ]
      );
      await pool.execute(
        `INSERT INTO user_settings (user_id, theme, default_mode, save_history_by_default, email_notifications)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE theme=VALUES(theme)`,
        [
          user.id,
          settings.theme,
          settings.defaultMode,
          settings.saveHistoryByDefault ? 1 : 0,
          settings.emailNotifications ? 1 : 0,
        ]
      );
    });
  }

  onUserUpdated(user: StoredUser): void {
    this.runSafe('onUserUpdated', async (pool) => {
      await pool.execute(
        `UPDATE users
         SET name = ?, password_hash = ?, password_salt = ?, role = ?, status = ?, last_login_at = ?
         WHERE id = ?`,
        [
          user.name,
          user.passwordHash,
          user.passwordSalt,
          user.role,
          user.status,
          toMysqlDate(user.lastLoginAt),
          user.id,
        ]
      );
    });
  }

  onUserDeleted(userId: string): void {
    this.runSafe('onUserDeleted', async (pool) => {
      await pool.execute('DELETE FROM users WHERE id = ?', [userId]);
    });
  }

  onSettingsUpdated(userId: string, settings: UserSettings): void {
    this.runSafe('onSettingsUpdated', async (pool) => {
      await pool.execute(
        `INSERT INTO user_settings (user_id, theme, default_mode, save_history_by_default, email_notifications)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           theme = VALUES(theme),
           default_mode = VALUES(default_mode),
           save_history_by_default = VALUES(save_history_by_default),
           email_notifications = VALUES(email_notifications)`,
        [
          userId,
          settings.theme,
          settings.defaultMode,
          settings.saveHistoryByDefault ? 1 : 0,
          settings.emailNotifications ? 1 : 0,
        ]
      );
    });
  }

  onAnalysisInserted(record: AnalysisRecord): void {
    this.runSafe('onAnalysisInserted', async (pool) => {
      await pool.execute(
        `INSERT INTO analysis_history (
          id, user_id, input_text, mode, mood, mood_confidence,
          sentiment, sentiment_confidence, emotion, emotion_confidence,
          intent, intent_confidence, word_count, character_count, sentence_count,
          readability_grade, explanation, probabilities_json, keywords_json,
          statistics_json, deep_insights_json, model_version, source_label,
          is_shared, share_token, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          record.userId,
          record.text,
          record.mode,
          record.mood,
          record.moodConfidence,
          record.sentiment,
          record.sentimentConfidence,
          record.emotion,
          record.emotionConfidence,
          record.intent,
          record.intentConfidence,
          record.statistics.wordCount,
          record.statistics.characterCount,
          record.statistics.sentenceCount,
          record.statistics.readabilityGrade,
          record.explanation,
          JSON.stringify({
            mood: record.moodProbabilities,
            sentiment: record.sentimentProbabilities,
            emotion: record.emotionProbabilities,
            intent: record.intentProbabilities,
          }),
          JSON.stringify(record.keywords),
          JSON.stringify(record.statistics),
          record.deepInsights ? JSON.stringify(record.deepInsights) : null,
          record.modelVersion,
          record.sourceLabel || null,
          record.isShared ? 1 : 0,
          record.shareToken || null,
          toMysqlDate(record.createdAt),
        ]
      );

      for (const kw of record.keywords.slice(0, 12)) {
        await pool.execute(
          `INSERT INTO analysis_keywords (analysis_id, term, tfidf_score, weight_contribution)
           VALUES (?, ?, ?, ?)`,
          [record.id, kw.term.slice(0, 80), kw.tfidfScore, kw.weightContribution]
        );
      }
    });
  }

  onFavoriteToggled(userId: string, analysisId: string, isFavorite: boolean): void {
    this.runSafe('onFavoriteToggled', async (pool) => {
      if (isFavorite) {
        await pool.execute(
          `INSERT IGNORE INTO saved_favorites (user_id, analysis_id) VALUES (?, ?)`,
          [userId, analysisId]
        );
      } else {
        await pool.execute(
          `DELETE FROM saved_favorites WHERE user_id = ? AND analysis_id = ?`,
          [userId, analysisId]
        );
      }
    });
  }

  onShareUpdated(userId: string, analysisId: string, isShared: boolean, shareToken: string | null): void {
    this.runSafe('onShareUpdated', async (pool) => {
      await pool.execute(
        `UPDATE analysis_history SET is_shared = ?, share_token = ? WHERE id = ? AND user_id = ?`,
        [isShared ? 1 : 0, shareToken, analysisId, userId]
      );
    });
  }

  onAnalysisDeleted(userId: string, analysisId: string): void {
    this.runSafe('onAnalysisDeleted', async (pool) => {
      await pool.execute(`DELETE FROM analysis_history WHERE id = ? AND user_id = ?`, [
        analysisId,
        userId,
      ]);
    });
  }

  onTrainingUpserted(ex: TrainingExample): void {
    this.runSafe('onTrainingUpserted', async (pool) => {
      await pool.execute(
        `INSERT INTO training_examples (id, text, mood, sentiment, emotion, intent, source, reviewed)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           text = VALUES(text),
           mood = VALUES(mood),
           sentiment = VALUES(sentiment),
           emotion = VALUES(emotion),
           intent = VALUES(intent),
           source = VALUES(source),
           reviewed = VALUES(reviewed)`,
        [ex.id, ex.text, ex.mood, ex.sentiment, ex.emotion, ex.intent, ex.source, ex.reviewed ? 1 : 0]
      );
    });
  }

  onTrainingDeleted(id: string): void {
    this.runSafe('onTrainingDeleted', async (pool) => {
      await pool.execute(`DELETE FROM training_examples WHERE id = ?`, [id]);
    });
  }

  onLogAdded(entry: StructuredLogEntry): void {
    this.runSafe('onLogAdded', async (pool) => {
      await pool.execute(
        `INSERT INTO usage_events (id, user_id, level, event_type, details, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          entry.id,
          entry.userId || null,
          entry.level,
          entry.event.slice(0, 80),
          entry.details.slice(0, 500),
          toMysqlDate(entry.timestamp),
        ]
      );
    });
  }

  // Dedicated multimodal persistence helpers (no raw photos/audio stored!)
  public saveModelVersion(model: ModelVersionRecord): void {
    this.runSafe('saveModelVersion', async (pool) => {
      await pool.execute('UPDATE model_versions SET is_active = 0');
      await pool.execute(
        `INSERT INTO model_versions (
          version, algorithm, dataset_size, vocabulary_size,
          mood_accuracy, mood_macro_f1, sentiment_accuracy, intent_accuracy,
          is_active, notes, metrics_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE is_active = VALUES(is_active), metrics_json = VALUES(metrics_json)`,
        [
          model.version,
          model.algorithm.slice(0, 180),
          model.datasetSize,
          model.vocabularySize,
          model.metrics.mood.accuracy,
          model.metrics.mood.macroF1,
          model.metrics.sentiment.accuracy,
          model.metrics.intent.accuracy,
          1,
          model.notes.slice(0, 255),
          JSON.stringify(model.metrics),
          toMysqlDate(model.createdAt),
        ]
      );
    });
  }

  public saveFaceEmotionResult(userId: string, res: FaceEmotionResult): void {
    this.runSafe('saveFaceEmotionResult', async (pool) => {
      await pool.execute(
        `INSERT INTO face_emotion_logs (
          id, user_id, face_detected, dominant_mood, dominant_emotion, sentiment,
          confidence, energy_level, summary, suggested_sentence, facial_cues_json, breakdown_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          userId,
          res.faceDetected ? 1 : 0,
          res.dominantMood,
          res.dominantEmotion,
          res.sentiment,
          res.confidence,
          res.energyLevel,
          res.summary,
          res.suggestedReflectionSentence || null,
          JSON.stringify(res.facialCues),
          JSON.stringify(res.emotionBreakdown),
        ]
      );
    });
  }

  public recordUserLogin(params: {
    userId: string;
    userName: string;
    email: string;
    loginMethod: 'password' | 'register' | 'guest';
    ipAddress?: string;
    userAgent?: string;
  }): void {
    this.runSafe('recordUserLogin', async (pool) => {
      await pool.execute(
        `INSERT INTO user_logins (id, user_id, user_name, email, login_method, ip_address, user_agent)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          params.userId,
          params.userName.slice(0, 100),
          params.email.slice(0, 180),
          params.loginMethod,
          (params.ipAddress || '').slice(0, 64) || null,
          (params.userAgent || '').slice(0, 255) || null,
        ]
      );
    });
  }

  public saveVoiceTranscription(userId: string, res: VoiceTranscriptionResult, mimeType: string): void {
    this.runSafe('saveVoiceTranscription', async (pool) => {
      await pool.execute(
        `INSERT INTO voice_transcriptions (
          id, user_id, transcript, detected_language, source_mime, char_count
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          userId,
          res.transcript,
          res.detectedLanguage.slice(0, 64),
          mimeType.slice(0, 64),
          res.transcript.length,
        ]
      );
    });
  }
}

export const mysqlService = new SentimentMySqlService();
