'use strict';

const crypto = require('crypto');

// Vercel adds DATABASE_URL by itself when you connect a Neon database.
const databaseUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const secretFrom = (label) => crypto.createHash('sha256').update(`${label}:${databaseUrl}`).digest('hex');
const hosted = Boolean(process.env.VERCEL);

module.exports = {
  port: Number(process.env.PORT || 5000),
  databaseUrl,

  session: {
    secret: process.env.SESSION_SECRET || secretFrom('session'),
    name: 'foodzone.sid',
    maxAgeMs: 30 * 24 * 60 * 60 * 1000,
  },

  security: {
    otpSecret: process.env.OTP_SECRET || secretFrom('otp'),
    // Demo mode: OTP codes are written to the logs. Set SHOW_OTP=false to stop.
    dev: process.env.SHOW_OTP !== 'false',
    demoOtp: process.env.DEMO_OTP === 'true',
    secureCookie: hosted,
    trustProxy: hosted,
  },

  // AI assistant. Without a key the website still works with a simple reader.
  ai: {
    apiKey: process.env.AI_API_KEY || '',
    model: process.env.AI_MODEL || 'gemini-3.5-flash-lite',
  },

  client: {
    origin: process.env.CLIENT_ORIGIN || 'http://localhost:3000',
  },

  jobs: {
    expiryIntervalMs: Number(process.env.EXPIRY_INTERVAL_MS || 60_000),
    enabled: process.env.EXPIRY_JOB !== 'off',
  },

};
