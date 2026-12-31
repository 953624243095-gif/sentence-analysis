-- ============================================================================
-- SENTENCE ANALYSIS AI — Normalized MySQL 8 / MariaDB Schema (XAMPP Ready)
-- Target Database: `sentiment`
--
-- How to import in phpMyAdmin:
--   1. Click `sentiment` in the left sidebar.
--   2. Click the "Import" tab at the top.
--   3. Choose this file (`database/database.sql`) and click "Import" / "Go".
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `sentiment`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `sentiment`;

-- 1. Users & Role-Based Access Control
CREATE TABLE IF NOT EXISTS `users` (
  `id` CHAR(36) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(180) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `password_salt` VARCHAR(64) NOT NULL,
  `role` ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  `status` ENUM('active', 'suspended') NOT NULL DEFAULT 'active',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_login_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_role_status` (`role`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1b. User Login Activity (records every sign-in, registration & guest entry — zero plaintext passwords)
CREATE TABLE IF NOT EXISTS `user_logins` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `user_name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(180) NOT NULL,
  `login_method` ENUM('password', 'register', 'guest') NOT NULL DEFAULT 'password',
  `ip_address` VARCHAR(64) NULL,
  `user_agent` VARCHAR(255) NULL,
  `logged_in_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_logins_user_time` (`user_id`, `logged_in_at` DESC),
  KEY `idx_user_logins_email` (`email`),
  CONSTRAINT `fk_user_logins_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. User Settings (1:1 with users)
CREATE TABLE IF NOT EXISTS `user_settings` (
  `user_id` CHAR(36) NOT NULL,
  `theme` ENUM('light', 'dark', 'system') NOT NULL DEFAULT 'dark',
  `default_mode` ENUM('ml', 'deep') NOT NULL DEFAULT 'ml',
  `save_history_by_default` TINYINT(1) NOT NULL DEFAULT 1,
  `email_notifications` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_user_settings_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Model Versions Registry
CREATE TABLE IF NOT EXISTS `model_versions` (
  `version` VARCHAR(64) NOT NULL,
  `algorithm` VARCHAR(180) NOT NULL,
  `dataset_size` INT UNSIGNED NOT NULL,
  `vocabulary_size` INT UNSIGNED NOT NULL,
  `mood_accuracy` DECIMAL(5,4) NOT NULL,
  `mood_macro_f1` DECIMAL(5,4) NOT NULL,
  `sentiment_accuracy` DECIMAL(5,4) NOT NULL,
  `intent_accuracy` DECIMAL(5,4) NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 0,
  `notes` VARCHAR(255) NULL,
  `metrics_json` JSON NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`version`),
  KEY `idx_model_active` (`is_active`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Analysis History (strictly isolated per user_id)
CREATE TABLE IF NOT EXISTS `analysis_history` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `input_text` TEXT NOT NULL,
  `mode` ENUM('ml', 'deep') NOT NULL DEFAULT 'ml',
  `mood` ENUM('Happy', 'Sad', 'Angry', 'Excited', 'Fearful', 'Neutral') NOT NULL,
  `mood_confidence` DECIMAL(5,4) NOT NULL,
  `sentiment` ENUM('Positive', 'Negative', 'Neutral') NOT NULL,
  `sentiment_confidence` DECIMAL(5,4) NOT NULL,
  `emotion` ENUM('Joy', 'Sadness', 'Anger', 'Fear', 'Surprise', 'Disgust', 'Neutral') NOT NULL,
  `emotion_confidence` DECIMAL(5,4) NOT NULL,
  `intent` ENUM('Question', 'Request', 'Complaint', 'Appreciation', 'Suggestion', 'Statement', 'Command', 'Feedback') NOT NULL,
  `intent_confidence` DECIMAL(5,4) NOT NULL,
  `word_count` INT UNSIGNED NOT NULL,
  `character_count` INT UNSIGNED NOT NULL,
  `sentence_count` INT UNSIGNED NOT NULL,
  `readability_grade` DECIMAL(4,1) NOT NULL DEFAULT 0.0,
  `explanation` TEXT NOT NULL,
  `probabilities_json` JSON NOT NULL,
  `keywords_json` JSON NULL,
  `statistics_json` JSON NULL,
  `deep_insights_json` JSON NULL,
  `model_version` VARCHAR(64) NOT NULL,
  `source_label` VARCHAR(64) NULL,
  `is_shared` TINYINT(1) NOT NULL DEFAULT 0,
  `share_token` CHAR(32) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_analysis_share_token` (`share_token`),
  KEY `idx_analysis_user_created` (`user_id`, `created_at` DESC),
  KEY `idx_analysis_user_mood` (`user_id`, `mood`),
  KEY `idx_analysis_user_sentiment` (`user_id`, `sentiment`),
  KEY `idx_analysis_user_intent` (`user_id`, `intent`),
  CONSTRAINT `fk_analysis_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Extracted TF-IDF Keywords (1:N with analysis_history)
CREATE TABLE IF NOT EXISTS `analysis_keywords` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `analysis_id` CHAR(36) NOT NULL,
  `term` VARCHAR(80) NOT NULL,
  `tfidf_score` DECIMAL(6,4) NOT NULL,
  `weight_contribution` DECIMAL(7,4) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_keywords_analysis` (`analysis_id`),
  KEY `idx_keywords_term` (`term`),
  CONSTRAINT `fk_keywords_analysis`
    FOREIGN KEY (`analysis_id`) REFERENCES `analysis_history` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Saved Favorites
CREATE TABLE IF NOT EXISTS `saved_favorites` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` CHAR(36) NOT NULL,
  `analysis_id` CHAR(36) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user_analysis_fav` (`user_id`, `analysis_id`),
  KEY `idx_fav_analysis` (`analysis_id`),
  CONSTRAINT `fk_fav_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_fav_analysis`
    FOREIGN KEY (`analysis_id`) REFERENCES `analysis_history` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Face Emotion Detection Results (stores structured results only — zero raw photos)
CREATE TABLE IF NOT EXISTS `face_emotion_logs` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `face_detected` TINYINT(1) NOT NULL DEFAULT 1,
  `dominant_mood` ENUM('Happy', 'Sad', 'Angry', 'Excited', 'Fearful', 'Neutral') NOT NULL,
  `dominant_emotion` ENUM('Joy', 'Sadness', 'Anger', 'Fear', 'Surprise', 'Disgust', 'Neutral') NOT NULL,
  `sentiment` ENUM('Positive', 'Negative', 'Neutral') NOT NULL,
  `confidence` DECIMAL(5,4) NOT NULL,
  `energy_level` ENUM('Low', 'Moderate', 'High') NOT NULL DEFAULT 'Moderate',
  `summary` TEXT NOT NULL,
  `suggested_sentence` TEXT NULL,
  `facial_cues_json` JSON NOT NULL,
  `breakdown_json` JSON NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_face_user_created` (`user_id`, `created_at` DESC),
  CONSTRAINT `fk_face_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Voice-to-Text Transcriptions (stores text transcripts only — zero raw audio blobs)
CREATE TABLE IF NOT EXISTS `voice_transcriptions` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `transcript` TEXT NOT NULL,
  `detected_language` VARCHAR(64) NOT NULL DEFAULT 'Unknown',
  `source_mime` VARCHAR(64) NULL,
  `char_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_voice_user_created` (`user_id`, `created_at` DESC),
  CONSTRAINT `fk_voice_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Usage Events & Audit Logs
CREATE TABLE IF NOT EXISTS `usage_events` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NULL,
  `level` ENUM('info', 'warn', 'error') NOT NULL DEFAULT 'info',
  `event_type` VARCHAR(80) NOT NULL,
  `details` VARCHAR(500) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_events_user_created` (`user_id`, `created_at` DESC),
  KEY `idx_events_type_created` (`event_type`, `created_at` DESC),
  CONSTRAINT `fk_events_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Training Corpus (supports review queue & versioning)
CREATE TABLE IF NOT EXISTS `training_examples` (
  `id` CHAR(36) NOT NULL,
  `text` VARCHAR(500) NOT NULL,
  `mood` ENUM('Happy', 'Sad', 'Angry', 'Excited', 'Fearful', 'Neutral') NOT NULL,
  `sentiment` ENUM('Positive', 'Negative', 'Neutral') NOT NULL,
  `emotion` ENUM('Joy', 'Sadness', 'Anger', 'Fear', 'Surprise', 'Disgust', 'Neutral') NOT NULL,
  `intent` ENUM('Question', 'Request', 'Complaint', 'Appreciation', 'Suggestion', 'Statement', 'Command', 'Feedback') NOT NULL,
  `source` ENUM('curated_baseline', 'review_queue', 'user_custom') NOT NULL DEFAULT 'user_custom',
  `reviewed` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_training_mood_source` (`mood`, `source`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
