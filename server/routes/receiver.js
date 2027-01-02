'use strict';

const express = require('express');
const {
  query,
  connectionQuery,
  withTransaction,
  isRetryableLockError,
} = require('../db');
const {
  HttpError,
  asyncHandler,
  iso,
  publicPhotoPath,
  parsePositiveInt,
  parseCoordinate,
  isUniqueViolation,
} = require('../helpers');
const { requireRole } = require('../middleware/auth');
const { saveImage, removeImage } = require('../middleware/upload');

const router = express.Router();
const receiverOnly = requireRole('receiver');

const POST_COLUMNS = `
  p.id, p.hall_id, p.food_type, p.notes, p.plates_total, p.plates_available,
  p.cooked_at, p.expires_at, p.pickup_window, p.photo, p.status,
  h.name AS hall_name, h.address AS hall_address, h.lat AS hall_lat,
  h.lng AS hall_lng,
  to_jsonb(p) ->> 'hall_photo' AS hall_photo
`;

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
    hall: {
      id: row.hall_id,
      name: row.hall_name,
      address: row.hall_address,
      lat: Number(row.hall_lat),
      lng: Number(row.hall_lng),
    },
    distance_km: row.distance_km === null || row.distance_km === undefined
      ? null
      : Number(row.distance_km),
  };
}

function mapReservation(row, { includePhone }) {
  return {
    id: row.id,
    post_id: row.post_id,
    plates: Number(row.plates),
    status: row.status,
    points_awarded: row.status === 'collected',
    created_at: iso(row.created_at),
    expires_at: iso(row.expires_at),
    collected_at: row.collected_at ? iso(row.collected_at) : null,
    post: {
      id: row.post_id,
      food_type: row.food_type,
      photo: publicPhotoPath(row.photo),
      status: row.post_status,
      expires_at: iso(row.post_expires_at),
    },
    hall: {
      id: row.hall_id,
      name: row.hall_name,
      address: row.hall_address,
      lat: Number(row.hall_lat),
      lng: Number(row.hall_lng),
      ...(includePhone ? { phone: row.hall_phone } : {}),
    },
  };
}

async function loadActiveReservation(receiverId) {
  const rows = await query(
    `SELECT r.id, r.post_id, r.plates, r.status, r.created_at,
            r.expires_at, r.collected_at,
            p.food_type, p.photo, p.status AS post_status, p.expires_at AS post_expires_at,
            h.id AS hall_id, h.name AS hall_name, h.address AS hall_address,
            h.lat AS hall_lat, h.lng AS hall_lng, h.phone AS hall_phone
       FROM reservations r
       JOIN posts p ON p.id = r.post_id
       JOIN halls h ON h.id = p.hall_id
      WHERE r.receiver_id = ? AND r.status = 'reserved'
      ORDER BY r.id DESC
      LIMIT 1`,
    [receiverId],
  );
  return rows[0] ? mapReservation(rows[0], { includePhone: true }) : null;
}

// ---------------------------------------------------------------------------
// Public feed
// ---------------------------------------------------------------------------
router.get(
  '/posts',
  asyncHandler(async (req, res) => {
    const hasLat = req.query.lat !== undefined && req.query.lat !== '';
    const hasLng = req.query.lng !== undefined && req.query.lng !== '';

    let lat = null;
    let lng = null;

    if (hasLat || hasLng) {
      if (!hasLat || !hasLng) {
        throw new HttpError(400, 'Provide both lat and lng, or neither');
      }
      lat = parseCoordinate(req.query.lat);
      lng = parseCoordinate(req.query.lng);
      if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        throw new HttpError(400, 'Invalid latitude or longitude');
      }
    }

    const posts = await findLivePosts(lat, lng);

    res.json({
      posts,
      server_now: new Date().toISOString(),
      radius_km: lat !== null && lng !== null ? 3 : null,
    });
  }),
);

// Shared by the food feed and the AI assistant, so both follow the same rules.
async function findLivePosts(lat, lng) {
    const useLocation = lat !== null && lng !== null;

    const baseWhere = `
      p.is_deleted = 0 AND p.status = 'live'
      AND p.expires_at > UTC_TIMESTAMP()
      AND p.plates_available > 0
      AND h.status = 'approved'
    `;

    let rows;
    if (useLocation) {
      rows = await query(
        `SELECT * FROM (
           SELECT ${POST_COLUMNS},
             ROUND((
               6371 * ACOS(
                 LEAST(1.0, GREATEST(-1.0,
                   COS(RADIANS(?)) * COS(RADIANS(h.lat)) *
                   COS(RADIANS(h.lng) - RADIANS(?)) +
                   SIN(RADIANS(?)) * SIN(RADIANS(h.lat))
                 ))
               ))::numeric, 1
             ) AS distance_km
           FROM posts p
           JOIN halls h ON h.id = p.hall_id
           WHERE ${baseWhere}
         ) AS nearby
         WHERE nearby.distance_km <= 3
         ORDER BY nearby.distance_km ASC, nearby.expires_at ASC`,
        [lat, lng, lat],
      );
    } else {
      rows = await query(
        `SELECT ${POST_COLUMNS}, NULL AS distance_km
           FROM posts p
           JOIN halls h ON h.id = p.hall_id
          WHERE ${baseWhere}
          ORDER BY p.expires_at ASC`,
      );
    }

    return rows.map(mapPost);
}

router.get(
  '/posts/:id',
  asyncHandler(async (req, res) => {
    const postId = parsePositiveInt(req.params.id);
    if (!postId) throw new HttpError(404, 'Post not found');

    const rows = await query(
      `SELECT ${POST_COLUMNS}, NULL AS distance_km
         FROM posts p
         JOIN halls h ON h.id = p.hall_id
        WHERE p.id = ?
          AND p.is_deleted = 0 AND p.status = 'live'
          AND p.expires_at > UTC_TIMESTAMP()
          AND h.status = 'approved'
        LIMIT 1`,
      [postId],
    );

    if (!rows.length) throw new HttpError(404, 'This post is no longer available');

    res.json({ post: mapPost(rows[0]), server_now: new Date().toISOString() });
  }),
);

// ---------------------------------------------------------------------------
// Reservations
// ---------------------------------------------------------------------------
router.post(
  '/reservations',
  receiverOnly,
  asyncHandler(async (req, res) => {
    const postId = parsePositiveInt(req.body.post_id ?? req.body.postId);
    const plates = parsePositiveInt(req.body.plates);

    if (!postId) throw new HttpError(400, 'A valid post id is required');
    if (!plates) throw new HttpError(400, 'Number of plates must be a whole number');
    if (plates > 25) throw new HttpError(400, 'You can reserve between 1 and 25 plates');

    const receiverId = req.session.userId;

    let reservationId;
    try {
      reservationId = await withTransaction(
        async (connection) => {
          const userRows = await connectionQuery(
            connection,
            "SELECT id, suspended FROM users WHERE id = ? AND role = 'receiver' LIMIT 1",
            [receiverId],
          );
          if (!userRows.length) throw new HttpError(401, 'Please sign in again');
          if (userRows[0].suspended) {
            throw new HttpError(403, 'Your account is suspended. Contact an admin to reactivate it.');
          }

          const postRows = await connectionQuery(
            connection,
            `SELECT p.id, p.hall_id, p.status, p.expires_at, p.plates_available,
                    h.status AS hall_status
               FROM posts p
               JOIN halls h ON h.id = p.hall_id
              WHERE p.id = ?
              FOR UPDATE`,
            [postId],
          );

          const post = postRows[0];
          if (!post) throw new HttpError(404, 'Post not found');
          if (post.hall_status !== 'approved') {
            throw new HttpError(409, 'This hall is not approved to distribute food');
          }
          if (post.status !== 'live' || new Date(post.expires_at).getTime() <= Date.now()) {
            throw new HttpError(409, 'This post is no longer available');
          }

          const activeRows = await connectionQuery(
            connection,
            "SELECT id FROM reservations WHERE receiver_id = ? AND status = 'reserved' LIMIT 1",
            [receiverId],
          );
          if (activeRows.length) {
            throw new HttpError(409, 'You already have an active reservation');
          }

          const available = Number(post.plates_available);
          if (available < plates) {
            throw new HttpError(409, `Only ${available} plate${available === 1 ? '' : 's'} left`);
          }

          const updated = await connectionQuery(
            connection,
            `UPDATE posts
                SET plates_available = plates_available - ?
              WHERE id = ?
                AND status = 'live'
                AND expires_at > UTC_TIMESTAMP()
                AND plates_available >= ?`,
            [plates, postId, plates],
          );
          if (updated.affectedRows !== 1) {
            throw new HttpError(409, 'The last plates were just taken. Please refresh.');
          }

          const inserted = await connectionQuery(
            connection,
            `INSERT INTO reservations
               (post_id, receiver_id, plates, status, created_at, expires_at)
             VALUES (?, ?, ?, 'reserved', UTC_TIMESTAMP(),
                     DATE_ADD(UTC_TIMESTAMP(), INTERVAL 20 MINUTE))`,
            [postId, receiverId, plates],
          );

          return inserted.insertId;
        },
        { retries: 1 },
      );
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new HttpError(409, 'You already have an active reservation');
      }
      if (isRetryableLockError(err)) {
        throw new HttpError(409, 'Another person is reserving right now. Please try again.');
      }
      throw err;
    }

    const reservation = await loadActiveReservation(receiverId);
    res.status(201).json({
      reservation,
      reservation_id: reservationId,
      server_now: new Date().toISOString(),
    });
  }),
);

router.get(
  '/reservations/active',
  receiverOnly,
  asyncHandler(async (req, res) => {
    const reservation = await loadActiveReservation(req.session.userId);
    res.json({ reservation, server_now: new Date().toISOString() });
  }),
);

router.post(
  '/reservations/:id/collect',
  receiverOnly,
  asyncHandler(async (req, res) => {
    const reservationId = parsePositiveInt(req.params.id);
    if (!reservationId) throw new HttpError(404, 'Reservation not found');

    const file = req.files && req.files.proof;
    if (!file) {
      throw new HttpError(400, 'Upload a proof photo before confirming collection');
    }

    const proofFilename = await saveImage(file, 'proofs');
    const receiverId = req.session.userId;

    try {
      const outcome = await withTransaction(
        async (connection) => {
          const rows = await connectionQuery(
            connection,
            `SELECT r.id, r.status, r.plates, r.post_id
               FROM reservations r
              WHERE r.id = ? AND r.receiver_id = ?
              FOR UPDATE`,
            [reservationId, receiverId],
          );

          if (!rows.length) throw new HttpError(404, 'Reservation not found');
          const reservation = rows[0];

          if (reservation.status === 'collected') {
            return { already: true, plates: Number(reservation.plates) };
          }
          if (reservation.status === 'expired') {
            throw new HttpError(409, 'This reservation has expired');
          }
          if (reservation.status === 'cancelled') {
            throw new HttpError(409, 'This reservation was cancelled');
          }

          const updated = await connectionQuery(
            connection,
            `UPDATE reservations
                SET status = 'collected', collected_at = UTC_TIMESTAMP(),
                    proof_photo = ?
              WHERE id = ? AND receiver_id = ? AND status = 'reserved'
                AND expires_at > UTC_TIMESTAMP()`,
            [proofFilename, reservationId, receiverId],
          );

          if (updated.affectedRows !== 1) {
            throw new HttpError(409, 'This reservation can no longer be collected');
          }

          const postRows = await connectionQuery(
            connection,
            'SELECT hall_id, plates_available FROM posts WHERE id = ? FOR UPDATE',
            [reservation.post_id],
          );
          const hallId = postRows[0].hall_id;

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

      if (outcome.already) {
        await removeImage('proofs', proofFilename);
      }

      res.json({
        ok: true,
        already_confirmed: outcome.already,
        points_awarded: outcome.already ? 0 : outcome.plates,
      });
    } catch (err) {
      await removeImage('proofs', proofFilename);
      throw err;
    }
  }),
);

router.post(
  '/reservations/:id/cancel',
  receiverOnly,
  asyncHandler(async (req, res) => {
    const reservationId = parsePositiveInt(req.params.id);
    if (!reservationId) throw new HttpError(404, 'Reservation not found');
    const receiverId = req.session.userId;

    const outcome = await withTransaction(
      async (connection) => {
        const rows = await connectionQuery(
          connection,
          `SELECT id, post_id, status, plates
             FROM reservations
            WHERE id = ? AND receiver_id = ?
            FOR UPDATE`,
          [reservationId, receiverId],
        );

        if (!rows.length) throw new HttpError(404, 'Reservation not found');
        const reservation = rows[0];

        if (reservation.status !== 'reserved') {
          if (reservation.status === 'cancelled') return { already: true };
          throw new HttpError(409, `A ${reservation.status} reservation cannot be cancelled`);
        }

        const updated = await connectionQuery(
          connection,
          `UPDATE reservations
              SET status = 'cancelled'
            WHERE id = ? AND status = 'reserved' AND expires_at > UTC_TIMESTAMP()`,
          [reservationId],
        );

        if (updated.affectedRows !== 1) {
          throw new HttpError(409, 'This reservation has already expired or changed');
        }

        await connectionQuery(
          connection,
          `UPDATE posts
              SET plates_available = LEAST(plates_total, plates_available + ?)
            WHERE id = ?`,
          [reservation.plates, reservation.post_id],
        );

        return { already: false };
      },
      { retries: 1 },
    );

    res.json({ ok: true, already_cancelled: outcome.already });
  }),
);

// ---------------------------------------------------------------------------
// Receiver history
// ---------------------------------------------------------------------------
router.get(
  '/me/pickups',
  receiverOnly,
  asyncHandler(async (req, res) => {
    const receiverId = req.session.userId;

    const userRows = await query(
      "SELECT id, first_name, phone, strikes, suspended FROM users WHERE id = ? AND role = 'receiver' LIMIT 1",
      [receiverId],
    );
    if (!userRows.length) throw new HttpError(401, 'Please sign in again');

    const rows = await query(
      `SELECT r.id, r.plates, r.status, r.created_at, r.expires_at,
              r.collected_at, p.id AS post_id, p.food_type, p.photo,
              p.status AS post_status, p.expires_at AS post_expires_at,
              h.id AS hall_id, h.name AS hall_name, h.address AS hall_address,
              h.lat AS hall_lat, h.lng AS hall_lng
         FROM reservations r
         JOIN posts p ON p.id = r.post_id
         JOIN halls h ON h.id = p.hall_id
        WHERE r.receiver_id = ?
        ORDER BY r.id DESC
        LIMIT 50`,
      [receiverId],
    );

    res.json({
      user: {
        id: userRows[0].id,
        first_name: userRows[0].first_name,
        phone: userRows[0].phone,
        strikes: Number(userRows[0].strikes),
        suspended: Boolean(userRows[0].suspended),
      },
      pickups: rows.map((row) => ({
        id: row.id,
        plates: Number(row.plates),
        status: row.status,
        points_awarded: row.status === 'collected',
        created_at: iso(row.created_at),
        expires_at: iso(row.expires_at),
        collected_at: row.collected_at ? iso(row.collected_at) : null,
        post: {
          id: row.post_id,
          food_type: row.food_type,
          photo: publicPhotoPath(row.photo),
          status: row.post_status,
          expires_at: iso(row.post_expires_at),
        },
        hall: {
          id: row.hall_id,
          name: row.hall_name,
          address: row.hall_address,
          lat: Number(row.hall_lat),
          lng: Number(row.hall_lng),
        },
      })),
    });
  }),
);

// ---------------------------------------------------------------------------
// Abuse flag (receiver reports a post)
// ---------------------------------------------------------------------------
router.post(
  '/posts/:id/flag',
  receiverOnly,
  asyncHandler(async (req, res) => {
    const postId = parsePositiveInt(req.params.id);
    if (!postId) throw new HttpError(404, 'Post not found');

    const reason = String(req.body.reason || '').trim();
    if (reason.length < 3) throw new HttpError(400, 'Please describe the problem');
    if (reason.length > 500) throw new HttpError(400, 'Reason must be 500 characters or fewer');

    const receiverId = req.session.userId;

    const postRows = await query('SELECT id FROM posts WHERE id = ? LIMIT 1', [postId]);
    if (!postRows.length) throw new HttpError(404, 'Post not found');

    const reservationRows = await query(
      `SELECT id FROM reservations
        WHERE post_id = ? AND receiver_id = ?
          AND status IN ('reserved', 'collected')
        LIMIT 1`,
      [postId, receiverId],
    );
    if (!reservationRows.length) {
      throw new HttpError(403, 'You can only flag a post you reserved or collected');
    }

    const existing = await query(
      `SELECT id FROM abuse_flags
        WHERE kind = 'post' AND post_id = ? AND flagged_by = ? AND status = 'open'
        LIMIT 1`,
      [postId, receiverId],
    );
    if (existing.length) {
      throw new HttpError(409, 'You already have an open flag on this post');
    }

    await query(
      `INSERT INTO abuse_flags (kind, post_id, flagged_by, reason, status, created_at)
       VALUES ('post', ?, ?, ?, 'open', UTC_TIMESTAMP())`,
      [postId, receiverId, reason],
    );

    res.status(201).json({ ok: true, message: 'Report sent to the admin' });
  }),
);

module.exports = router;
module.exports.findLivePosts = findLivePosts;