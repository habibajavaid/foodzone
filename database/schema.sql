-- FoodZone - MySQL 8.0 (InnoDB) schema
-- Compatible with MariaDB 10.4 (XAMPP) for local development.
-- All timestamps are stored in UTC. The app sets its session time_zone to +00:00.

CREATE DATABASE IF NOT EXISTS foodzone
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE foodzone;

SET time_zone = '+00:00';
SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS abuse_flags;
DROP TABLE IF EXISTS reservations;
DROP TABLE IF EXISTS posts;
DROP TABLE IF EXISTS otp_codes;
DROP TABLE IF EXISTS halls;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

-- Receivers and admins share this table. Hall managers live in `halls`.
CREATE TABLE users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  role ENUM('receiver', 'admin') NOT NULL,
  phone VARCHAR(20) NULL,
  first_name VARCHAR(60) NULL,
  username VARCHAR(40) NULL,
  password_hash CHAR(64) NULL,
  strikes TINYINT UNSIGNED NOT NULL DEFAULT 0,
  suspended TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_phone (phone),
  UNIQUE KEY uq_users_username (username),
  CONSTRAINT chk_users_strikes CHECK (strikes BETWEEN 0 AND 3),
  CONSTRAINT chk_users_suspended CHECK (suspended IN (0, 1)),
  CONSTRAINT chk_users_role_fields CHECK (
    (role = 'receiver'
      AND phone IS NOT NULL
      AND first_name IS NOT NULL
      AND username IS NULL
      AND password_hash IS NULL)
    OR
    (role = 'admin'
      AND phone IS NULL
      AND first_name IS NULL
      AND username IS NOT NULL
      AND password_hash IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE halls (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  address VARCHAR(255) NOT NULL,
  lat DECIMAL(10, 7) NOT NULL,
  lng DECIMAL(10, 7) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  points INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  approved_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_halls_phone (phone),
  KEY idx_halls_status_points (status, points),
  CONSTRAINT chk_halls_lat CHECK (lat BETWEEN -90 AND 90),
  CONSTRAINT chk_halls_lng CHECK (lng BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE otp_codes (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  phone VARCHAR(20) NOT NULL,
  purpose ENUM('login', 'hall_register') NOT NULL DEFAULT 'login',
  code_hash CHAR(64) NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  used TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_otp_lookup (phone, purpose, used, created_at),
  KEY idx_otp_rate (phone, created_at),
  CONSTRAINT chk_otp_attempts CHECK (attempts BETWEEN 0 AND 5),
  CONSTRAINT chk_otp_used CHECK (used IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE posts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  hall_id INT UNSIGNED NOT NULL,
  food_type VARCHAR(120) NOT NULL,
  notes VARCHAR(500) NULL,
  plates_total SMALLINT UNSIGNED NOT NULL,
  plates_available SMALLINT UNSIGNED NOT NULL,
  cooked_at DATETIME NOT NULL,
  photo VARCHAR(255) NOT NULL,
  pickup_window TINYINT UNSIGNED NOT NULL,
  status ENUM('live', 'closed', 'removed') NOT NULL DEFAULT 'live',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_posts_feed (status, expires_at),
  KEY idx_posts_hall (hall_id, created_at),
  CONSTRAINT fk_posts_hall FOREIGN KEY (hall_id) REFERENCES halls (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_posts_total CHECK (plates_total BETWEEN 1 AND 500),
  CONSTRAINT chk_posts_available CHECK (plates_available BETWEEN 0 AND plates_total),
  CONSTRAINT chk_posts_window CHECK (pickup_window IN (30, 45, 60))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE reservations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  post_id INT UNSIGNED NOT NULL,
  receiver_id INT UNSIGNED NOT NULL,
  plates SMALLINT UNSIGNED NOT NULL,
  status ENUM('reserved', 'collected', 'expired', 'cancelled') NOT NULL DEFAULT 'reserved',
  proof_photo VARCHAR(255) NULL,
  points_awarded TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  collected_at DATETIME NULL,
  -- One active reservation per receiver, enforced by the database itself.
  active_receiver_id INT UNSIGNED GENERATED ALWAYS AS (
    CASE WHEN status = 'reserved' THEN receiver_id ELSE NULL END
  ) STORED,
  PRIMARY KEY (id),
  UNIQUE KEY uq_one_active_reservation (active_receiver_id),
  KEY idx_reservations_post (post_id, status),
  KEY idx_reservations_receiver (receiver_id, created_at),
  KEY idx_reservations_expiry (status, expires_at),
  CONSTRAINT fk_reservations_post FOREIGN KEY (post_id) REFERENCES posts (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_reservations_receiver FOREIGN KEY (receiver_id) REFERENCES users (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_reservations_plates CHECK (plates BETWEEN 1 AND 25),
  CONSTRAINT chk_reservations_points CHECK (points_awarded IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE abuse_flags (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  kind ENUM('post', 'receiver') NOT NULL,
  post_id INT UNSIGNED NULL,
  receiver_id INT UNSIGNED NULL,
  flagged_by INT UNSIGNED NULL,
  reason VARCHAR(500) NOT NULL,
  status ENUM('open', 'dismissed', 'actioned') NOT NULL DEFAULT 'open',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_flags_status (status, created_at),
  KEY idx_flags_receiver (receiver_id, status),
  KEY idx_flags_post (post_id, status),
  CONSTRAINT fk_flags_post FOREIGN KEY (post_id) REFERENCES posts (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_flags_receiver FOREIGN KEY (receiver_id) REFERENCES users (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_flags_flagged_by FOREIGN KEY (flagged_by) REFERENCES users (id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT chk_flags_target CHECK (
    (kind = 'post' AND post_id IS NOT NULL)
    OR
    (kind = 'receiver' AND receiver_id IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Database-level 3-hour freshness guard (API checks as well).
DROP TRIGGER IF EXISTS trg_posts_freshness_before_insert;

DELIMITER //
CREATE TRIGGER trg_posts_freshness_before_insert
BEFORE INSERT ON posts
FOR EACH ROW
BEGIN
  IF NEW.cooked_at > UTC_TIMESTAMP() THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Cooked time cannot be in the future';
  END IF;

  IF NEW.cooked_at < UTC_TIMESTAMP() - INTERVAL 180 MINUTE THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Food cooked more than 3 hours ago cannot be posted';
  END IF;
END//
DELIMITER ;
