'use strict';

const express = require('express');
const { HttpError, asyncHandler, parseCoordinate } = require('../helpers');
const { parseIntent, FOOD_WORDS } = require('../ai');
const { findLivePosts } = require('./receiver');

const router = express.Router();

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

function matchesFood(post, foods) {
  if (!foods.length) return true;
  const text = `${post.food_type} ${post.notes || ''}`.toLowerCase();
  const found = (food) => FOOD_WORDS[food].some((word) => new RegExp(`\\b${word}s?\\b`).test(text));
  // "sweet" and "rice" are groups of dishes.
  if (foods.includes('sweet') && /zarda|kheer|halwa/.test(text)) return true;
  if (foods.includes('rice') && /biryani|pulao/.test(text)) return true;
  // "chicken biryani" must match both words.
  return foods.every(found);
}

router.post(
  '/query',
  asyncHandler(async (req, res) => {
    const text = String(req.body.text || '').trim();
    if (text.length < 2 || text.length > 200) {
      throw new HttpError(400, 'Write your request in 2 to 200 characters');
    }

    let lat = parseCoordinate(req.body.lat);
    let lng = parseCoordinate(req.body.lng);
    if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      lat = null;
      lng = null;
    }

    const intent = await parseIntent(text, { allowAi: mayUseAi(req) });
    const plates = Math.min(intent.plates || 1, 25);

    // Same rules as the food feed: live, not expired, approved hall, 3 km.
    const posts = await findLivePosts(lat, lng);
    // Nearest first when we know the location, otherwise soonest expiry first.
    const matches = posts.filter((p) => p.plates_available >= plates && matchesFood(p, intent.foods));
    const post = matches[0] || null;

    let reply;
    if (post) {
      const where = post.distance_km === null ? '' : `, ${post.distance_km.toFixed(1)} km away`;
      reply = `${post.food_type} at ${post.hall.name}${where}. ${post.plates_available} plates are left. Reserve ${plates}?`;
    } else {
      const area = lat === null ? 'right now' : 'within 3 km right now';
      reply = `I found no matching food with ${plates} plate${plates === 1 ? '' : 's'} ${area}. Try another food or fewer plates.`;
    }
    if (intent.plates > 25) reply += ' One reservation can have at most 25 plates.';
    if (intent.nearby && lat === null) reply += ' Press "Use my location" to search near you.';

    res.json({
      reply,
      suggestion: post ? { post, plates } : null,
      understood: { foods: intent.foods, plates: intent.plates, nearby: intent.nearby },
      used_ai: intent.usedAi,
    });
  }),
);

module.exports = router;
