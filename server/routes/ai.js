'use strict';

const AI_KEY = process.env.AI_API_KEY || '';

/**
 * Parse natural language into intent:
 * { food_hints: string[], plates: number|null, nearby: boolean }
 */
async function parseIntent(text) {
  if (!AI_KEY) {
    return fallbackParse(text);
  }

  const prompt = `Extract JSON only (no markdown) from this user request for a food rescue app.
User: "${text}"
Return:
{"food_hints": string[], "plates": number|null, "nearby": boolean}
Rules:
- food_hints: up to 3 short keywords/categories from the request (e.g. "rice", "biryani", "sweet", "karahi", "pulao", "zarda", "samosa"). If user says "rice", return ["rice"]; if "qareeb wali biryani", return ["biryani"].
- plates: number 1-25 or null
- nearby: true if near/nearby/qareeb/close, else false`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${AI_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      }
    );
    const data = await res.json();
    const raw =
      data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
    const clean = raw.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(clean);
    return {
      food_hints: Array.isArray(parsed.food_hints)
        ? parsed.food_hints.filter(Boolean).slice(0, 3)
        : [],
      plates: Number(parsed.plates) || null,
      nearby: Boolean(parsed.nearby),
    };
  } catch (err) {
    console.error('[ai] parseIntent failed:', err.message);
    return fallbackParse(text);
  }
}

function fallbackParse(text) {
  const t = String(text || '').toLowerCase();
  const platesMatch = t.match(/(\d{1,2})\s*plate/);
  const hintMap = {
    rice: ['rice', 'biryani', 'pulao', 'zarda'],
    biryani: ['biryani'],
    karahi: ['karahi'],
    pulao: ['pulao'],
    sweet: ['zarda', 'dessert', 'samosa'],
    dessert: ['zarda', 'dessert', 'samosa'],
    samosa: ['samosa'],
    naan: ['naan'],
    qorma: ['qorma'],
  };
  let hints = [];
  for (const key of Object.keys(hintMap)) {
    if (t.includes(key)) {
      hints = hintMap[key];
      break;
    }
  }
  const nearby = /(near|nearby|qareeb|close|paas)/.test(t);
  return {
    food_hints: hints,
    plates: platesMatch ? Number(platesMatch[1]) : null,
    nearby,
  };
}

/**
 * Detect food name from an image buffer using Gemini Vision.
 * Returns a short food name string or null.
 */
async function detectFoodName(imageBuffer) {
  if (!AI_KEY || !imageBuffer) return null;

  const base64 = Buffer.from(imageBuffer).toString('base64');
  const prompt = `Look at this food photo and return ONLY the food name as plain text, short (2-4 words), e.g. "Chicken Biryani", "Mutton Karahi", "Zarda Rice", "Chicken Pulao", "Samosa". Do not add explanation.`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${AI_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: 'image/jpeg',
                    data: base64,
                  },
                },
              ],
            },
          ],
        }),
      }
    );
    const data = await res.json();
    const raw =
      data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
    const clean = raw.replace(/```/g, '').replace(/^["']|["']$/g, '').trim();
    if (!clean) return null;
    return clean.slice(0, 80);
  } catch (err) {
    console.error('[ai] detectFoodName failed:', err.message);
    return null;
  }
}

module.exports = { parseIntent, detectFoodName };

const { parseIntent, detectFoodName } = require('../ai');