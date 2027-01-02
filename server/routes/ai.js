'use strict';
 
const express = require('express');
const { HttpError, asyncHandler, parseCoordinate } = require('../helpers');
const { parseIntent, matchesFood, detectFoodName } = require('../ai');
const { requireRole } = require('../middleware/auth');
const { findLivePosts } = require('./receiver');
 
const router = express.Router();
 
const NOT_FOUND = 'No matching live food found right now. Please try another food or nearby area.';
 
// Protects the free API quota: 20 AI requests per signed-in receiver in 10 minutes.
function mayUseAi(req) {
  if (!req.session || req.session.role !== 'receiver') return false;
  const now = Date.now();
  const usage = req.session.aiUsage;
  if (!usage || now - usage.start > 10 * 60 * 1000) {
    req.session.aiUsage = { start: now, count: 1 };
    return true;
  }
  usage.count += 1;
  return usage.count <= 20;
}
 
router.post(
  '/query',
  asyncHandler(async (req, res) => {
    const text = String((req.body && req.body.text) || '').trim();
    if (text.length < 2 || text.length > 200) {
      throw new HttpError(400, 'Please write your request in 2 to 200 characters.');
    }
 
    let lat = parseCoordinate(req.body.lat);
    let lng = parseCoordinate(req.body.lng);
    if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      lat = null;
      lng = null;
    }
 
    const intent = await parseIntent(text, { allowAi: mayUseAi(req) });
    const plates = Math.min(intent.plates || 1, 25);
    const answer = (reply, matches = [], needsLocation = false) =>
      res.json({
        reply,
        matches,
        suggested_plates: plates,
        needs_location: needsLocation,
        understood: { foods: intent.foods, plates: intent.plates, nearby: intent.nearby },
        used_ai: intent.usedAi,
        server_now: new Date().toISOString(),
      });
 
    if (intent.unknownFood) return answer(NOT_FOUND);
    if (intent.nearby && lat === null) {
      return answer('Please allow location access so that I can find food near you.', [], true);
    }
 
    let posts;
    try {
      // Same rules as the feed. The 3 km filter applies only to "nearby" requests.
      posts = await findLivePosts(intent.nearby ? lat : null, intent.nearby ? lng : null);
    } catch (err) {
      console.error('[ai] search failed:', err.message);
      throw new HttpError(503, 'The assistant cannot search right now. Please try again shortly.');
    }
 
    // Already sorted: nearest then soonest expiry, or soonest expiry only.
    const matches = posts
      .filter((p) => p.plates_available >= plates && matchesFood(p, intent.foods))
      .slice(0, 3);
    if (!matches.length) return answer(NOT_FOUND);
 
    let reply = `I found ${matches.length} matching post${matches.length === 1 ? '' : 's'}${
      intent.nearby ? ' within 3 km' : ''
    }. Please choose one to reserve.`;
    if (intent.plates > 25) reply += ' One reservation can have at most 25 plates.';
    return answer(reply, matches);
  }),
);
 
// Hall photo auto-fill. It only suggests a name; nothing is posted here.
router.post(
  '/food-name',
  requireRole('hall'),
  asyncHandler(async (req, res) => {
    const photo = req.files && req.files.photo;
    const data = photo && !Array.isArray(photo) && !photo.truncated ? photo.data : null;
    const isJpg = data && data[0] === 0xff && data[1] === 0xd8;
    const isPng = data && data[0] === 0x89 && data[1] === 0x50;
    if (!isJpg && !isPng) throw new HttpError(400, 'Please choose a JPG or PNG photo up to 4 MB.');
 
    // At most 20 photo checks per hall session in 10 minutes.
    const now = Date.now();
    const usage = req.session.photoUsage;
    if (!usage || now - usage.start > 10 * 60 * 1000) req.session.photoUsage = { start: now, count: 1 };
    else usage.count += 1;
 
    const name =
      req.session.photoUsage.count <= 20 ? await detectFoodName(data, isJpg ? 'image/jpeg' : 'image/png') : null;
 
    res.json({
      food_name: name,
      message: name
        ? `AI suggestion: ${name}. Please check the food name before posting.`
        : 'The photo could not be read automatically. Please type the food name.',
    });
  }),
);
 
module.exports = router;