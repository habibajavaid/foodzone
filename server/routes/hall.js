'use strict';

const express = require('express');
const {
  query,
  connectionQuery,
  withTransaction,
} = require('../db');
const {
  HttpError,
  asyncHandler,
  iso,
  publicPhotoPath,
  normalizePhone,
  isValidPhone,
  parsePositiveInt,
  parseCoordinate,
  toMysqlUtc,
  isUniqueViolation,
} = require('../helpers');
const { consumeOtp } = require('../otp');
const { requireRole } = require('../middleware/auth');
const { establishSession, STAFF_SESSION_MS } = require('../middleware/session');
const { saveImage, removeImage } = require('../middleware/upload');

const router = express.Router();
const hallOnly = requireRole('hall');

const PICKUP_WINDOWS = [30, 45, 60];
const FRESHNESS_LIMIT_MS = 180 * 60 * 1000;

function mapPost(row) {
  return {
    id: row.id,
    food_type: row.food_type,
    notes: row.notes,
    plates_total: Number(row.plates_total),
    plates_available: Number(row.plates_available),
    cooked_at: iso(row.cooked_at),
    expires_at: iso(row.expires_at),
    pickup_window: Number(row.pickup_window),
    photo: publicPhotoPath(row.photo),
    hall_photo: row.hall_photo ? publicPhotoPath(row.hall_photo) : null,
    status: row.status,
    created_at: iso(row.created_at),
    stats: {
      reserved_count: Number(row.reserved_count || 0),
      reserved_plates: Number(row.reserved_plates || 0),
      collected_plates: Number(row.collected_plates || 0),
      expired_plates: Number(row.expired_plates || 0),
      cancelled_plates: Number(row.cancelled_plates || 0),
      points_earned: Number(row.points_earned || 0),
    },
  };
}

function mapHallReservation(row) {
  return {
    id: row.id,
    post_id: row.post_id,
    plates: Number(row.plates),
    status: row.status,
    created_at: iso(row.created_at),
    expires_at: iso(row.expires_at),
    collected_at: row.collected_at ? iso(row.collected_at) : null,
    receiver_first_name: row.receiver_first_name,
    post_food_type: row.post_food_type,
  };
}

const POST_STATS_SELECT = `
  p.id, p.food_type, p.notes, p.plates_total, p.plates_available,
  p.cooked_at, p.expires_at, p.pickup_window, p.photo, p.status, p.created_at,
  to_jsonb(p) ->> 'hall_photo' AS hall_photo,
  COALESCE(SUM(CASE WHEN r.status = 'reserved' THEN 1 ELSE 0 END), 0) AS reserved_count,
  COALESCE(SUM(CASE WHEN r.status = 'reserved' THEN r.plates ELSE 0 END), 0) AS reserved_plates,
  COALESCE(SUM(CASE WHEN r.status = 'collected' THEN r.plates ELSE 0 END), 0) AS collected_plates,
  COALESCE(SUM(CASE WHEN r.status = 'expired' THEN r.plates ELSE 0 END), 0) AS expired_plates,
  COALESCE(SUM(CASE WHEN r.status = 'cancelled' THEN r.plates ELSE 0 END), 0) AS cancelled_plates,
  COALESCE(SUM(CASE WHEN r.status = 'collected' THEN r.plates ELSE 0 END), 0) AS points_earned
`;

async function getHall(hallId) {
  const rows = await query(
    `SELECT id, name, address, lat, lng, phone, status, points, created_at, approved_at
       FROM halls WHERE id = ? LIMIT 1`,
    [hallId],
  );
  return rows[0] || null;
}

// ---------------------------------------------------------------------------
// Hall registration (public, OTP protected)
// ---------------------------------------------------------------------------
router.post(
  '/halls/register',
  asyncHandler(async (req, res) => {
    const name = String(req.body.name || '').trim();
    const address = String(req.body.address || '').trim();
    const phone = normalizePhone(req.body.phone);
    const otp = String(req.body.otp || req.body.code || '').trim();
    const lat = parseCoordinate(req.body.lat);
    const lng = parseCoordinate(req.body.lng);

    if (name.length < 2 || name.length > 120) {
      throw new HttpError(400, 'Hall name must be between 2 and 120 characters');
    }
    if (address.length < 5 || address.length > 255) {
      throw new HttpError(400, 'Address must be between 5 and 255 characters');
    }
    if (!isValidPhone(phone)) {
      throw new HttpError(400, 'Enter a valid Pakistani mobile number');
    }
    if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      throw new HttpError(400, 'A valid latitude and longitude are required');
    }
    if (!/^\d{6}$/.test(otp)) {
      throw new HttpError(400, 'Enter the 6-digit OTP');
    }

    await consumeOtp(phone, 'hall_register', otp);

    const existingHall = await query('SELECT id FROM halls WHERE phone = ? LIMIT 1', [phone]);
    const existingUser = await query('SELECT id FROM users WHERE phone = ? LIMIT 1', [phone]);
    if (existingHall.length || existingUser.length) {
      throw new HttpError(409, 'This phone number is already registered');
    }

    let result;
    try {
      result = await query(
        `INSERT INTO halls (name, address, lat, lng, phone, status, points, created_at)
         VALUES (?, ?, ?, ?, ?, 'pending', 0, UTC_TIMESTAMP())`,
        [name, address, lat, lng, phone],
      );
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new HttpError(409, 'This phone number is already registered');
      }
      throw err;
    }

    const hallId = result.insertId;
    await establishSession(req, { role: 'hall', hallId }, STAFF_SESSION_MS);

    res.status(201).json({
      user: {
        role: 'hall',
        id: hallId,
        name,
        address,
        lat,
        lng,
        phone,
        status: 'pending',
        points: 0,
      },
      message: 'Hall submitted for admin approval',
    });
  }),
);

router.get(
  '/hall/me',
  hallOnly,
  asyncHandler(async (req, res) => {
    const hall = await getHall(req.session.hallId);
    if (!hall) throw new HttpError(401, 'Please sign in again');

    res.json({
      hall: {
        id: hall.id,
        name: hall.name,
        address: hall.address,
        lat: Number(hall.lat),
        lng: Number(hall.lng),
        phone: hall.phone,
        status: hall.status,
        points: Number(hall.points),
        created_at: iso(hall.created_at),
        approved_at: hall.approved_at ? iso(hall.approved_at) : null,
      },
    });
  }),
);

// ---------------------------------------------------------------------------
// Create a surplus food post
// ---------------------------------------------------------------------------
router.post(
  '/hall/posts',
  hallOnly,
  asyncHandler(async (req, res) => {
    const hall = await getHall(req.session.hallId);
    if (!hall) throw new HttpError(401, 'Please sign in again');
    if (hall.status !== 'approved') {
      throw new HttpError(403, 'Your hall must be approved by an admin before posting food');
    }

    const foodType = String(req.body.food_type || req.body.foodType || '').trim();
    const notes = String(req.body.notes || '').trim();
    const platesTotal = parsePositiveInt(req.body.plates_total ?? req.body.plates);
    const pickupWindow = Number(req.body.pickup_window ?? req.body.pickupWindow);
    const cookedAtRaw = req.body.cooked_at ?? req.body.cookedAt;
    const freshConfirmed = String(
      req.body.fresh_confirmed ?? req.body.freshConfirmed ?? '',
    ).toLowerCase();

    if (foodType.length < 2 || foodType.length > 120) {
      throw new HttpError(400, 'Food type must be between 2 and 120 characters');
    }
    if (notes.length > 500) {
      throw new HttpError(400, 'Notes must be 500 characters or fewer');
    }
    if (!platesTotal || platesTotal > 500) {
      throw new HttpError(400, 'Plates must be a whole number between 1 and 500');
    }
    if (!PICKUP_WINDOWS.includes(pickupWindow)) {
      throw new HttpError(400, 'Pickup window must be 30, 45 or 60 minutes');
    }
    if (!['true', '1', 'on', 'yes'].includes(freshConfirmed)) {
      throw new HttpError(400, 'Please confirm the food is fresh and safe to share');
    }

    if (!cookedAtRaw) throw new HttpError(400, 'Cooked time is required');
    const cookedAt = new Date(cookedAtRaw);
    if (Number.isNaN(cookedAt.getTime())) {
      throw new HttpError(400, 'Cooked time is not a valid date');
    }
    const nowMs = Date.now();
    if (cookedAt.getTime() > nowMs) {
      throw new HttpError(400, 'Cooked time cannot be in the future');
    }
    if (nowMs - cookedAt.getTime() > FRESHNESS_LIMIT_MS) {
      throw new HttpError(400, 'Food cooked more than 3 hours ago cannot be posted');
    }

    const photo = req.files && req.files.photo;
    if (!photo) throw new HttpError(400, 'A food photo is required');

    const photoFilename = await saveImage(photo, 'posts');

    try {
      const result = await query(
        `INSERT INTO posts
           (hall_id, food_type, notes, plates_total, plates_available, cooked_at,
            photo, pickup_window, status, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'live', UTC_TIMESTAMP(),
                 DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))`,
        [
          hall.id,
          foodType,
          notes || null,
          platesTotal,
          platesTotal,
          toMysqlUtc(cookedAt),
          photoFilename,
          pickupWindow,
          pickupWindow,
        ],
      );

      // The hall photo is optional: a problem with it must not stop the food post.
      let warning = null;
      const hallPhoto = req.files && req.files.hall_photo;
      if (hallPhoto) {
        let hallFilename = null;
        try {
          hallFilename = await saveImage(hallPhoto, 'posts');
          await query('UPDATE posts SET hall_photo = ? WHERE id = ?', [hallFilename, result.insertId]);
        } catch (err) {
          console.error('[hall photo]', err.message);
          await removeImage('posts', hallFilename);
          warning = 'Food is posted, but the hall photo could not be saved.';
        }
      }

      const rows = await query(
        `SELECT ${POST_STATS_SELECT}
           FROM posts p
           LEFT JOIN reservations r ON r.post_id = p.id
          WHERE p.id = ?
          GROUP BY p.id`,
        [result.insertId],
      );

      res.status(201).json({ post: mapPost(rows[0]), warning });
    } catch (err) {
      await removeImage('posts', photoFilename);
      throw err;
    }
  }),
);

// ---------------------------------------------------------------------------
// Hall dashboard (polled every 5 seconds by the client)
// ---------------------------------------------------------------------------
router.get(
  '/hall/posts',
  hallOnly,
  asyncHandler(async (req, res) => {
    const hall = await getHall(req.session.hallId);
    if (!hall) throw new HttpError(401, 'Please sign in again');

    const postRows = await query(
      `SELECT ${POST_STATS_SELECT}
         FROM posts p
         LEFT JOIN reservations r ON r.post_id = p.id
        WHERE p.hall_id = ?
        GROUP BY p.id
        ORDER BY p.created_at DESC
        LIMIT 50`,
      [hall.id],
    );

    const reservationRows = await query(
      `SELECT r.id, r.post_id, r.plates, r.status, r.created_at, r.expires_at, r.collected_at,
              u.first_name AS receiver_first_name, p.food_type AS post_food_type
         FROM reservations r
         JOIN posts p ON p.id = r.post_id
         JOIN users u ON u.id = r.receiver_id
        WHERE p.hall_id = ? AND r.status = 'reserved'
        ORDER BY r.expires_at ASC
        LIMIT 200`,
      [hall.id],
    );

    res.json({
      hall: {
        id: hall.id,
        name: hall.name,
        address: hall.address,
        status: hall.status,
        points: Number(hall.points),
      },
      posts: postRows.map(mapPost),
      reservations: reservationRows.map(mapHallReservation),
      server_now: new Date().toISOString(),
    });
  }),
);

async function loadHallPost(hallId, postId) {
  const rows = await query(
    `SELECT ${POST_STATS_SELECT}
       FROM posts p
       LEFT JOIN reservations r ON r.post_id = p.id
      WHERE p.id = ? AND p.hall_id = ?
      GROUP BY p.id`,
    [postId, hallId],
  );
  return rows[0] || null;
}

async function loadPostReservations(hallId, postId) {
  const rows = await query(
    `SELECT r.id, r.post_id, r.plates, r.status, r.created_at,
            r.expires_at, r.collected_at, u.first_name AS receiver_first_name,
            p.food_type AS post_food_type
       FROM reservations r
       JOIN posts p ON p.id = r.post_id
       JOIN users u ON u.id = r.receiver_id
      WHERE p.id = ? AND p.hall_id = ?
      ORDER BY r.id DESC
      LIMIT 200`,
    [postId, hallId],
  );
  return rows.map(mapHallReservation);
}

router.get(
  '/hall/posts/:id',
  hallOnly,
  asyncHandler(async (req, res) => {
    const postId = parsePositiveInt(req.params.id);
    if (!postId) throw new HttpError(404, 'Post not found');

    const post = await loadHallPost(req.session.hallId, postId);
    if (!post) throw new HttpError(404, 'Post not found');

    res.json({
      post: mapPost(post),
      reservations: await loadPostReservations(req.session.hallId, postId),
      server_now: new Date().toISOString(),
    });
  }),
);

router.get(
  '/hall/posts/:id/report',
  hallOnly,
  asyncHandler(async (req, res) => {
    const postId = parsePositiveInt(req.params.id);
    if (!postId) throw new HttpError(404, 'Post not found');

    const post = await loadHallPost(req.session.hallId, postId);
    if (!post) throw new HttpError(404, 'Post not found');

    const mapped = mapPost(post);
    res.json({
      report: {
        post: mapped,
        posted_plates: mapped.plates_total,
        collected_plates: mapped.stats.collected_plates,
        left_over_plates: mapped.plates_available,
        reserved_plates: mapped.stats.reserved_plates,
        expired_plates: mapped.stats.expired_plates,
        cancelled_plates: mapped.stats.cancelled_plates,
        points_earned: mapped.stats.points_earned,
        status: mapped.status,
      },
      reservations: await loadPostReservations(req.session.hallId, postId),
      server_now: new Date().toISOString(),
    });
  }),
);

// ---------------------------------------------------------------------------
// Mark a reservation as handed over. Idempotent: points are awarded once.
// ---------------------------------------------------------------------------
// A hall removes its own post. Nothing is deleted: the row is only marked (is_deleted = 1).
router.post(
  '/hall/posts/:id/remove',
  hallOnly,
  asyncHandler(async (req, res) => {
    const postId = parsePositiveInt(req.params.id);
    if (!postId) throw new HttpError(404, 'Post not found');

    await withTransaction(
      async (connection) => {
        const rows = await connectionQuery(
          connection,
          'SELECT id FROM posts WHERE id = ? AND hall_id = ? FOR UPDATE',
          [postId, req.session.hallId],
        );
        // Another hall's post looks absent.
        if (!rows.length) throw new HttpError(404, 'Post not found');

        await connectionQuery(
          connection,
          "UPDATE posts SET status = 'removed', is_deleted = 1 WHERE id = ?",
          [postId],
        );
        // Waiting receivers are cancelled, without a strike.
        await connectionQuery(
          connection,
          "UPDATE reservations SET status = 'cancelled' WHERE post_id = ? AND status = 'reserved'",
          [postId],
        );
      },
      { retries: 1 },
    );

    res.json({ ok: true });
  }),
);

router.post(
  '/hall/reservations/:id/handover',
  hallOnly,
  asyncHandler(async (req, res) => {
    const reservationId = parsePositiveInt(req.params.id);
    if (!reservationId) throw new HttpError(404, 'Reservation not found');

    const hallId = req.session.hallId;

    const outcome = await withTransaction(
      async (connection) => {
        const rows = await connectionQuery(
          connection,
          `SELECT r.id, r.status, r.plates, r.post_id, p.hall_id
             FROM reservations r
             JOIN posts p ON p.id = r.post_id
            WHERE r.id = ? AND p.hall_id = ?
            FOR UPDATE`,
          [reservationId, hallId],
        );

        if (!rows.length) {
          // Ownership is checked in SQL: another hall's reservation looks absent.
          throw new HttpError(404, 'Reservation not found');
        }

        const reservation = rows[0];

        if (reservation.status === 'collected') {
          return { already: true, plates: Number(reservation.plates) };
        }
        if (reservation.status !== 'reserved') {
          throw new HttpError(409, `A ${reservation.status} reservation cannot be handed over`);
        }

        const updated = await connectionQuery(
          connection,
          `UPDATE reservations
              SET status = 'collected', collected_at = UTC_TIMESTAMP()
            WHERE id = ? AND status = 'reserved' AND expires_at > UTC_TIMESTAMP()`,
          [reservationId],
        );

        if (updated.affectedRows !== 1) {
          throw new HttpError(409, 'This reservation has expired or was already collected');
        }

        await connectionQuery(
          connection,
          'UPDATE halls SET points = points + ? WHERE id = ?',
          [reservation.plates, hallId],
        );

        await connectionQuery(
          connection,
          `UPDATE posts
              SET status = 'closed'
            WHERE id = ?
              AND status = 'live'
              AND plates_available = 0
              AND NOT EXISTS (
                SELECT 1 FROM reservations r
                 WHERE r.post_id = posts.id AND r.status = 'reserved'
              )`,
          [reservation.post_id],
        );

        return { already: false, plates: Number(reservation.plates) };
      },
      { retries: 1 },
    );

    res.json({
      ok: true,
      already_confirmed: outcome.already,
      points_awarded: outcome.already ? 0 : outcome.plates,
    });
  }),
);

module.exports = router;