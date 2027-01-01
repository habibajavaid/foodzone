'use strict';

const AI_KEY = process.env.AI_API_KEY || '';

/**
 * Parse natural language into intent:
 * { food_type: 'biryani'|null, plates: number|null, nearby: boolean }
 */
async function parseIntent(text) {
  if (!AI_KEY) {
    // Fallback rule-based parse (no AI)
    return fallbackParse(text);
  }

  const prompt = `Extract JSON only (no markdown) from this user request for a food rescue app.
User: "${text}"
Return: {"food_type": string|null, "plates": number|null, "nearby": boolean}
Rules:
- food_type: e.g. biryani, karahi, pulao, dessert, zarda, naan, or null if not mentioned
- plates: number 1-25, or null
- nearby: true if user says near/nearby/qareeb/close, else false`;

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
      food_type: parsed.food_type || null,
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
  const foods = ['biryani', 'karahi', 'pulao', 'zarda', 'dessert', 'samosa', 'naan', 'qorma'];
  const food = foods.find((f) => t.includes(f)) || null;
  const nearby = /(near|nearby|qareeb|close|paas)/.test(t);
  return {
    food_type: food,
    plates: platesMatch ? Number(platesMatch[1]) : null,
    nearby,
  };
}

module.exports = { parseIntent };