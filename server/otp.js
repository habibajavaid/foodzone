'use strict';

const crypto = require('crypto');
const config = require('../config');
const { query, connectionQuery, withTransaction } = require('./db');
const { HttpError, hashOtp, hashesMatch } = require('./helpers');

const OTP_TTL_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;
const OTP_SEND_LIMIT = 3;
const OTP_SEND_WINDOW_MINUTES = 10;

function generateCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

async function assertSendAllowed(phone) {
  const rows = await query(
    `SELECT COUNT(*) AS sent
       FROM otp_codes
      WHERE phone = ?
        AND created_at > UTC_TIMESTAMP() - INTERVAL ${OTP_SEND_WINDOW_MINUTES} MINUTE`,
    [phone],
  );
  if (Number(rows[0].sent) >= OTP_SEND_LIMIT) {
    throw new HttpError(429, 'Too many OTP requests. Please wait 10 minutes.');
  }
}

/**
 * Creates a new OTP, invalidating any older unused code for the same purpose.
 * The plain code is never returned in an API response.
 */
async function issueOtp(phone, purpose) {
  await assertSendAllowed(phone);

  const code = generateCode();
  const codeHash = hashOtp(phone, code);

  // Both writes succeed together, or neither does.
  await withTransaction(async (connection) => {
    await connectionQuery(
      connection,
      `UPDATE otp_codes SET used = 1
        WHERE phone = ? AND purpose = ? AND used = 0`,
      [phone, purpose],
    );

    await connectionQuery(
      connection,
      `INSERT INTO otp_codes (phone, purpose, code_hash, attempts, used, created_at, expires_at)
       VALUES (?, ?, ?, 0, 0, UTC_TIMESTAMP(),
               DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${OTP_TTL_MINUTES} MINUTE))`,
      [phone, purpose, codeHash],
    );
  });

  if (config.security.dev) {
    console.log(`[OTP] ${purpose} code for ${phone}: ${code} (valid ${OTP_TTL_MINUTES} minutes)`);
  }

       return {
    expiresInSeconds: OTP_TTL_MINUTES * 60,
        demoCode: config.security.demoOtp ? code : null,
  };
}

/**
 * Verifies and consumes the newest unused OTP for this phone/purpose.
 * Wrong guesses increment attempts. Five wrong guesses lock the code.
 */
async function consumeOtp(phone, purpose, code) {
  const rows = await query(
    `SELECT id, code_hash, attempts, expires_at
       FROM otp_codes
      WHERE phone = ? AND purpose = ? AND used = 0
      ORDER BY id DESC
      LIMIT 1`,
    [phone, purpose],
  );

  if (!rows.length) {
    throw new HttpError(400, 'No valid OTP found. Please request a new code.');
  }

  const otp = rows[0];

  if (new Date(otp.expires_at).getTime() <= Date.now()) {
    throw new HttpError(400, 'This OTP has expired. Please request a new code.');
  }

  if (Number(otp.attempts) >= OTP_MAX_ATTEMPTS) {
    throw new HttpError(429, 'This OTP is locked. Please request a new code.');
  }

  if (!hashesMatch(hashOtp(phone, code), otp.code_hash)) {
    const nextAttempts = Number(otp.attempts) + 1;
    await query(
      'UPDATE otp_codes SET attempts = LEAST(attempts + 1, 5) WHERE id = ? AND used = 0',
      [otp.id],
    );
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      throw new HttpError(429, 'Too many incorrect attempts. Please request a new code.');
    }
    const left = OTP_MAX_ATTEMPTS - nextAttempts;
    throw new HttpError(400, `Incorrect OTP. ${left} attempt${left === 1 ? '' : 's'} left.`);
  }

  const result = await query(
    'UPDATE otp_codes SET used = 1 WHERE id = ? AND used = 0',
    [otp.id],
  );

  if (result.affectedRows !== 1) {
    throw new HttpError(409, 'This OTP was already used. Please request a new code.');
  }
}

module.exports = {
  OTP_TTL_MINUTES,
  OTP_MAX_ATTEMPTS,
  OTP_SEND_LIMIT,
  OTP_SEND_WINDOW_MINUTES,
  issueOtp,
  consumeOtp,
};
