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