'use strict';

const express = require('express');
const { query } = require('../db');
const { HttpError, asyncHandler, iso, publicPhotoPath } = require('../helpers');
const { parseIntent } = require('../ai');

const router = express.Router();

router.post(
  '/query',
  asyncHandler(async (req, res) => {
    const text = String(req.body.text || '').trim();
    if (!text) throw new HttpError(400, 'Please type or speak a request');

    const intent = await parseIntent(text);
    const hints = Array.isArray(intent.food_hints) ? intent.food_hints : [];

    const hasLat = req.body.lat !== undefined && req.body.lat !== null && req.body.lat !== '';
    const hasLng = req.body.lng !== undefined && req.body.lng !== null && req.body.lng !== '';
    const useLocation = intent.nearby && hasLat && hasLng;

    const lat = useLocation ? Number(req.body.lat) : null;
    const lng = useLocation ? Number(req.body.lng) : null;

    const params = [];
    let where = `
      p.status = 'live'
      AND p.expires_at > NOW()
      AND p.plates_available > 0
      AND h.status = 'approved'
    `;

    if (hints.length) {
      const likeParts = hints.map((h) => {
        params.push(`%${h}%`);
        return `(LOWER(p.food_type) LIKE LOWER($${params.length}) OR LOWER(COALESCE(p.notes,'')) LIKE LOWER($${params.length}))`;
      });
      where += ` AND (${likeParts.join(' OR ')})`;
    }

    if (intent.plates) {
      params.push(intent.plates);
      where += ` AND p.plates_available >= $${params.length}`;
    }

    let rows;
    if (useLocation) {
      params.push(lat, lng, lat);
      rows = await query(
        `SELECT p.id, p.food_type, p.plates_available, p.expires_at, p.photo,
                h.id AS hall_id, h.name AS hall_name, h.address AS hall_address,
                h.lat AS hall_lat, h.lng AS hall_lng,
                ROUND(
                  6371 * ACOS(
                    LEAST(1.0, GREATEST(-1.0,
                      COS(RADIANS($${params.length - 2})) * COS(RADIANS(h.lat)) *
                      COS(RADIANS(h.lng) - RADIANS($${params.length - 1})) +
                      SIN(RADIANS($${params.length - 2})) * SIN(RADIANS(h.lat))
                    ))
                  )::numeric, 1
                ) AS distance_km
           FROM posts p
           JOIN halls h ON h.id = p.hall_id
          WHERE ${where}
          ORDER BY distance_km ASC, p.expires_at ASC
          LIMIT 1`,
        params
      );
    } else {
      rows = await query(
        `SELECT p.id, p.food_type, p.plates_available, p.expires_at, p.photo,
                h.id AS hall_id, h.name AS hall_name, h.address AS hall_address,
                h.lat AS hall_lat, h.lng AS hall_lng,
                NULL AS distance_km
           FROM posts p
           JOIN halls h ON h.id = p.hall_id
          WHERE ${where}
          ORDER BY p.expires_at ASC
          LIMIT 1`,
        params
      );
    }

    if (!rows.length) {
      return res.json({
        intent,
        post: null,
        reply: 'No matching live food found right now. Try a different food or nearby area.',
      });
    }

    const r = rows[0];
    const plates = intent.plates || Math.min(4, Number(r.plates_available));

    const post = {
      id: r.id,
      food_type: r.food_type,
      plates_available: Number(r.plates_available),
      expires_at: iso(r.expires_at),
      photo: publicPhotoPath(r.photo),
      hall: {
        id: r.hall_id,
        name: r.hall_name,
        address: r.hall_address,
        lat: Number(r.hall_lat),
        lng: Number(r.hall_lng),
      },
      distance_km: r.distance_km === null ? null : Number(r.distance_km),
    };

    const distText = post.distance_km !== null ? `${post.distance_km} km away, ` : '';
    const reply = `${post.hall.name} — ${post.food_type} (${post.plates_available} plates left, ${distText}expires ${new Date(post.expires_at).toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' })}). Reserve ${plates} plate${plates === 1 ? '' : 's'}?`;

    res.json({ intent, post, suggested_plates: plates, reply });
  })
);

module.exports = router;