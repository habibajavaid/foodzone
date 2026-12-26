'use strict';

const express = require('express');
const { query } = require('../db');
const { asyncHandler } = require('../helpers');

const router = express.Router();

const RANKED_HALLS = `
  SELECT id, name, address, points, rank_no
    FROM (
      SELECT h.id, h.name, h.address, h.points,
             RANK() OVER (ORDER BY h.points DESC) AS rank_no
        FROM halls h
       WHERE h.status = 'approved'
    ) AS ranked
`;

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const topRows = await query(
      `${RANKED_HALLS} ORDER BY rank_no ASC, name ASC LIMIT 10`,
    );

    let mine = null;
    if (req.session && req.session.role === 'hall' && req.session.hallId) {
      const mineRows = await query(`${RANKED_HALLS} WHERE id = ? LIMIT 1`, [
        req.session.hallId,
      ]);
      if (mineRows.length) {
        mine = {
          rank: Number(mineRows[0].rank_no),
          id: mineRows[0].id,
          name: mineRows[0].name,
          address: mineRows[0].address,
          points: Number(mineRows[0].points),
        };
      }
    }

    res.json({
      leaderboard: topRows.map((row) => ({
        rank: Number(row.rank_no),
        id: row.id,
        name: row.name,
        address: row.address,
        points: Number(row.points),
      })),
      mine,
    });
  }),
);

module.exports = router;
