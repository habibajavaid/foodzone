'use strict';

const fs = require('fs');
const path = require('path');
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
  maskPhone,
  parsePositiveInt,
} = require('../helpers');
const { requireRole } = require('../middleware/auth');
const { DIRS } = require('../middleware/upload');

const router = express.Router();
router.use(requireRole('admin'));

// ---------------------------------------------------------------------------
// Hall approvals
// ---------------------------------------------------------------------------
router.get(
  '/pending-halls',
  asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT id, name, address, lat, lng, phone, status, created_at
         FROM halls
        WHERE status = 'pending'
        ORDER BY created_at ASC`,
    );

    res.json({
      halls: rows.map((row) => ({
        id: row.id,
        name: row.name,
        address: row.address,
        lat: Number(row.lat),
        lng: Number(row.lng),
        phone: maskPhone(row.phone),
        status: row.status,
        created_at: iso(row.created_at),
      })),
    });
  }),
);

async function decideHall(req, res, decision) {
  const hallId = parsePositiveInt(req.params.id);
  if (!hallId) throw new HttpError(404, 'Hall not found');

  const affected = await query(
    "UPDATE halls SET status = ?, approved_at = CASE WHEN ? = 'approved' THEN UTC_TIMESTAMP() ELSE NULL END WHERE id = ? AND status = 'pending'",
    [decision, decision, hallId],
  );

  if (affected.affectedRows !== 1) {
    const rows = await query('SELECT status FROM halls WHERE id = ? LIMIT 1', [hallId]);
    if (!rows.length) throw new HttpError(404, 'Hall not found');
    throw new HttpError(409, `This hall is already ${rows[0].status}`);
  }

  const rows = await query(
    'SELECT id, name, address, phone, status, points FROM halls WHERE id = ? LIMIT 1',
    [hallId],
  );
  const hall = rows[0];

  res.json({
    ok: true,
    hall: {
      id: hall.id,
      name: hall.name,
      address: hall.address,
      phone: maskPhone(hall.phone),
      status: hall.status,
      points: Number(hall.points),
    },
  });
}

router.post(
  '/halls/:id/approve',
  asyncHandler(async (req, res) => decideHall(req, res, 'approved')),
);

router.post(
  '/halls/:id/reject',
  asyncHandler(async (req, res) => decideHall(req, res, 'rejected')),
);

// ---------------------------------------------------------------------------
// Suspended receivers
// ---------------------------------------------------------------------------
router.get(
  '/suspended',
  asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT u.id, u.first_name, u.phone, u.strikes, u.suspended, u.created_at,
              (SELECT COUNT(*) FROM abuse_flags f
                WHERE f.kind = 'receiver' AND f.receiver_id = u.id AND f.status = 'open') AS open_flags
         FROM users u
        WHERE u.role = 'receiver' AND u.suspended = 1
        ORDER BY u.id DESC`,
    );

    res.json({
      receivers: rows.map((row) => ({
        id: row.id,
        first_name: row.first_name,
        phone: maskPhone(row.phone),
        strikes: Number(row.strikes),
        suspended: Boolean(row.suspended),
        open_flags: Number(row.open_flags),
        created_at: iso(row.created_at),
      })),
    });
  }),
);

router.post(
  '/receivers/:id/reactivate',
  asyncHandler(async (req, res) => {
    const receiverId = parsePositiveInt(req.params.id);
    if (!receiverId) throw new HttpError(404, 'Receiver not found');

    const outcome = await withTransaction(
      async (connection) => {
        const updated = await connectionQuery(
          connection,
          `UPDATE users
              SET strikes = 0, suspended = 0
            WHERE id = ? AND role = 'receiver' AND suspended = 1`,
          [receiverId],
        );

        if (updated.affectedRows !== 1) {
          const rows = await connectionQuery(
            connection,
            "SELECT suspended FROM users WHERE id = ? AND role = 'receiver' LIMIT 1",
            [receiverId],
          );
          if (!rows.length) throw new HttpError(404, 'Receiver not found');
          throw new HttpError(409, 'This receiver is not suspended');
        }

        await connectionQuery(
          connection,
          `UPDATE abuse_flags
              SET status = 'actioned', resolved_at = UTC_TIMESTAMP()
            WHERE kind = 'receiver' AND receiver_id = ? AND status = 'open'`,
          [receiverId],
        );

        return { ok: true };
      },
      { retries: 1 },
    );

    res.json(outcome);
  }),
);

// ---------------------------------------------------------------------------
// Abuse flags
// ---------------------------------------------------------------------------
router.get(
  '/abuse',
  asyncHandler(async (req, res) => {
    const rows = await query(
      `SELECT f.id, f.kind, f.reason, f.created_at, f.post_id, f.receiver_id,
              p.food_type, p.photo, p.status AS post_status,
              h.name AS hall_name,
              u.first_name AS receiver_first_name, u.phone AS receiver_phone,
              u.suspended AS receiver_suspended,
              fu.first_name AS flagged_by_first_name,
              (SELECT r.proof_photo
                 FROM reservations r
                WHERE r.post_id = f.post_id
                  AND r.receiver_id = f.flagged_by
                  AND r.proof_photo IS NOT NULL
                ORDER BY r.id DESC
                LIMIT 1) AS flag_proof
         FROM abuse_flags f
         LEFT JOIN posts p ON p.id = f.post_id
         LEFT JOIN halls h ON h.id = p.hall_id
         LEFT JOIN users u ON u.id = f.receiver_id
         LEFT JOIN users fu ON fu.id = f.flagged_by
        WHERE f.status = 'open'
        ORDER BY f.created_at ASC`,
    );

    res.json({
      flags: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        reason: row.reason,
        created_at: iso(row.created_at),
        post_id: row.post_id,
        receiver_id: row.receiver_id,
        post: row.post_id
          ? {
              id: row.post_id,
              food_type: row.food_type,
              photo: publicPhotoPath(row.photo),
              status: row.post_status,
              hall_name: row.hall_name,
            }
          : null,
        receiver: row.receiver_id
          ? {
              id: row.receiver_id,
              first_name: row.receiver_first_name,
              phone: maskPhone(row.receiver_phone),
              suspended: Boolean(row.receiver_suspended),
            }
          : null,
        flagged_by_first_name: row.flagged_by_first_name || null,
        proof_photo: row.flag_proof ? `/api/admin/proof/${row.flag_proof}` : null,
      })),
    });
  }),
);

router.post(
  '/abuse/:id/dismiss',
  asyncHandler(async (req, res) => {
    const flagId = parsePositiveInt(req.params.id);
    if (!flagId) throw new HttpError(404, 'Flag not found');

    const affected = await query(
      `UPDATE abuse_flags
          SET status = 'dismissed', resolved_at = UTC_TIMESTAMP()
        WHERE id = ? AND status = 'open'`,
      [flagId],
    );

    if (affected.affectedRows !== 1) {
      const rows = await query('SELECT status FROM abuse_flags WHERE id = ? LIMIT 1', [flagId]);
      if (!rows.length) throw new HttpError(404, 'Flag not found');
      throw new HttpError(409, 'This flag was already reviewed');
    }

    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------------------
// Remove a flagged post
// ---------------------------------------------------------------------------
router.post(
  '/posts/:id/remove',
  asyncHandler(async (req, res) => {
    const postId = parsePositiveInt(req.params.id);
    if (!postId) throw new HttpError(404, 'Post not found');

    const outcome = await withTransaction(
      async (connection) => {
        const rows = await connectionQuery(
          connection,
          'SELECT id, status FROM posts WHERE id = ? FOR UPDATE',
          [postId],
        );
        if (!rows.length) throw new HttpError(404, 'Post not found');
        if (rows[0].status === 'removed') return { already: true };

        await connectionQuery(
          connection,
          "UPDATE posts SET status = 'removed' WHERE id = ? AND status IN ('live', 'closed')",
          [postId],
        );

        await connectionQuery(
          connection,
          `UPDATE reservations
              SET status = 'cancelled'
            WHERE post_id = ? AND status = 'reserved'`,
          [postId],
        );

        await connectionQuery(
          connection,
          `UPDATE abuse_flags
              SET status = 'actioned', resolved_at = UTC_TIMESTAMP()
            WHERE post_id = ? AND status = 'open'`,
          [postId],
        );

        return { already: false };
      },
      { retries: 1 },
    );

    res.json({ ok: true, already_removed: outcome.already });
  }),
);

// ---------------------------------------------------------------------------
// Proof photos (admin only; never served by the public static mount)
// ---------------------------------------------------------------------------
router.get(
  '/proof/:file',
  asyncHandler(async (req, res) => {
    const filename = String(req.params.file || '');
    const safeName = path.basename(filename);
    if (safeName !== filename || !/^[0-9a-f-]{36}\.(jpg|png)$/i.test(safeName)) {
      throw new HttpError(404, 'Proof photo not found');
    }

    const fullPath = path.join(DIRS.proofs, safeName);
    if (!fs.existsSync(fullPath)) {
      throw new HttpError(404, 'Proof photo not found');
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(fullPath);
  }),
);

module.exports = router;
