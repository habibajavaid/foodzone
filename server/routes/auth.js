'use strict';

const express = require('express');
const { query } = require('../db');
const {
  HttpError,
  asyncHandler,
  sha256,
  hashesMatch,
  normalizePhone,
  isValidPhone,
} = require('../helpers');
const { issueOtp, consumeOtp } = require('../otp');
const config = require('../../config');
const { requireAuth } = require('../middleware/auth');
const {
  establishSession,
  RECEIVER_SESSION_MS,
  STAFF_SESSION_MS,
} = require('../middleware/session');

const router = express.Router();

function sessionUserFromRow(row) {
  return {
    role: 'receiver',
    id: row.id,
    first_name: row.first_name,
    phone: row.phone,
    strikes: Number(row.strikes),
    suspended: Boolean(row.suspended),
  };
}

router.post(
  '/otp/send',
  asyncHandler(async (req, res) => {
    const phone = normalizePhone(req.body.phone);
    const purpose = req.body.purpose === 'hall_register' ? 'hall_register' : 'login';

    if (!isValidPhone(phone)) {
      throw new HttpError(400, 'Enter a valid Pakistani mobile number, for example 03001234567');
    }

    if (purpose === 'hall_register') {
      const hallRows = await query('SELECT id FROM halls WHERE phone = ? LIMIT 1', [phone]);
      if (hallRows.length) {
        throw new HttpError(409, 'This phone number already belongs to a registered hall');
      }
      const userRows = await query('SELECT id FROM users WHERE phone = ? LIMIT 1', [phone]);
      if (userRows.length) {
        throw new HttpError(409, 'This phone number is already registered as a receiver');
      }
    }

    const result = await issueOtp(phone, purpose);

           res.json({
      ok: true,
            message: result.demoCode
        ? `Demo mode: your OTP is ${result.demoCode}.`
        : 'OTP created. Check the server logs.',
      expires_in_seconds: result.expiresInSeconds,
      demo_code: result.demoCode,
    });
  }),
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const wantsAdmin =
      req.body.mode === 'admin' ||
      req.body.username !== undefined ||
      (req.body.password !== undefined && req.body.phone === undefined);

    if (wantsAdmin) {
      const username = String(req.body.username || '').trim();
      const password = String(req.body.password || '');

      if (!username || !password) {
        throw new HttpError(400, 'Username and password are required');
      }

      const rows = await query(
        "SELECT id, username, password_hash FROM users WHERE username = ? AND role = 'admin' LIMIT 1",
        [username],
      );

      const admin = rows[0];
      if (!admin || !hashesMatch(sha256(password), admin.password_hash)) {
        throw new HttpError(401, 'Invalid username or password');
      }

      await establishSession(req, { role: 'admin', userId: admin.id }, STAFF_SESSION_MS);

      res.json({ user: { role: 'admin', id: admin.id, username: admin.username } });
      return;
    }

    const phone = normalizePhone(req.body.phone);
    const code = String(req.body.otp || req.body.code || '').trim();

    if (!isValidPhone(phone)) {
      throw new HttpError(400, 'Enter a valid Pakistani mobile number');
    }
    if (!/^\d{6}$/.test(code)) {
      throw new HttpError(400, 'Enter the 6-digit OTP');
    }

    const hallRows = await query(
      'SELECT id, name, status, points FROM halls WHERE phone = ? LIMIT 1',
      [phone],
    );
    const existingUserRows = await query(
      "SELECT id, first_name, phone, strikes, suspended FROM users WHERE phone = ? AND role = 'receiver' LIMIT 1",
      [phone],
    );

    if (req.body.as === 'hall' && !hallRows.length) {
      throw new HttpError(404, 'No wedding hall uses this number. Register your hall first.');
    }
    if (req.body.as === 'receiver' && hallRows.length) {
      throw new HttpError(409, 'This is a wedding hall number. Choose the Wedding hall tab.');
    }

    let newFirstName = null;
    if (!hallRows.length && !existingUserRows.length) {
      newFirstName = String(req.body.first_name || req.body.firstName || '')
        .trim()
        .replace(/\s+/g, ' ');
      if (!newFirstName) {
        throw new HttpError(400, 'First name is required for a new receiver account');
      }
      if (newFirstName.length > 60) {
        throw new HttpError(400, 'First name must be 60 characters or fewer');
      }
    }

    await consumeOtp(phone, 'login', code);

    if (hallRows.length) {
      const hall = hallRows[0];
      await establishSession(req, { role: 'hall', hallId: hall.id }, STAFF_SESSION_MS);
      res.json({
        user: {
          role: 'hall',
          id: hall.id,
          name: hall.name,
          phone,
          status: hall.status,
          points: Number(hall.points),
        },
      });
      return;
    }

    let receiver = existingUserRows[0];

    if (!receiver) {
      try {
        const result = await query(
          "INSERT INTO users (role, phone, first_name, strikes, suspended) VALUES ('receiver', ?, ?, 0, 0)",
          [phone, newFirstName],
        );
        const rows = await query(
          'SELECT id, first_name, phone, strikes, suspended FROM users WHERE id = ?',
          [result.insertId],
        );
        receiver = rows[0];
      } catch (err) {
        if (err && (err.code === 'ER_DUP_ENTRY' || err.errno === 1062)) {
          const rows = await query(
            "SELECT id, first_name, phone, strikes, suspended FROM users WHERE phone = ? AND role = 'receiver' LIMIT 1",
            [phone],
          );
          receiver = rows[0];
        } else {
          throw err;
        }
      }
    }

    await establishSession(req, { role: 'receiver', userId: receiver.id }, RECEIVER_SESSION_MS);

    res.json({ user: sessionUserFromRow(receiver) });
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.session.role === 'receiver') {
      const rows = await query(
        "SELECT id, first_name, phone, strikes, suspended FROM users WHERE id = ? AND role = 'receiver' LIMIT 1",
        [req.session.userId],
      );
      if (!rows.length) {
        req.session.destroy(() => {});
        throw new HttpError(401, 'Please sign in again');
      }
      res.json({ user: sessionUserFromRow(rows[0]) });
      return;
    }

    if (req.session.role === 'hall') {
      const rows = await query(
        'SELECT id, name, address, lat, lng, phone, status, points FROM halls WHERE id = ? LIMIT 1',
        [req.session.hallId],
      );
      if (!rows.length) {
        req.session.destroy(() => {});
        throw new HttpError(401, 'Please sign in again');
      }
      const hall = rows[0];
      res.json({
        user: {
          role: 'hall',
          id: hall.id,
          name: hall.name,
          address: hall.address,
          lat: Number(hall.lat),
          lng: Number(hall.lng),
          phone: hall.phone,
          status: hall.status,
          points: Number(hall.points),
        },
      });
      return;
    }

    if (req.session.role === 'admin') {
      const rows = await query(
        "SELECT id, username FROM users WHERE id = ? AND role = 'admin' LIMIT 1",
        [req.session.userId],
      );
      if (!rows.length) {
        req.session.destroy(() => {});
        throw new HttpError(401, 'Please sign in again');
      }
      res.json({ user: { role: 'admin', id: rows[0].id, username: rows[0].username } });
      return;
    }

    throw new HttpError(401, 'Please sign in to continue');
  }),
);

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    await new Promise((resolve) => {
      if (!req.session) {
        resolve();
        return;
      }
      req.session.destroy(() => resolve());
    });
    res.clearCookie(config.session.name);
    res.json({ ok: true });
  }),
);

module.exports = router;
