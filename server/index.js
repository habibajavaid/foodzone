'use strict';

const express = require('express');
const session = require('express-session');
const cors = require('cors');
const fileUpload = require('express-fileupload');
const aiRoutes = require('./routes/ai');

const config = require('../config');
const { MAX_BYTES, sendImage } = require('./middleware/upload');
const PgStore = require('connect-pg-simple')(session);
const { pool } = require('./db');
const { notFound, errorHandler } = require('./middleware/errors');
const { runExpiry, startExpiryJob } = require('./jobs/expiry');

const authRoutes = require('./routes/auth');
const receiverRoutes = require('./routes/receiver');
const hallRoutes = require('./routes/hall');
const adminRoutes = require('./routes/admin');
const leaderboardRoutes = require('./routes/leaderboard');

const app = express();

// No DELETE query: logout only marks the session as inactive (is_active = 0).
const sessionStore = new PgStore({ pool, pruneSessionInterval: false });
sessionStore.destroy = (sid, done) => {
  pool
    .query('UPDATE session SET is_active = 0, expire = to_timestamp(0) WHERE sid = $1', [sid])
    .then(() => done && done(), (err) => done && done(err));
};
app.disable('x-powered-by');

if (config.security.trustProxy) app.set('trust proxy', 1);

const allowedOrigins = new Set([
  config.client.origin,
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://localhost:3000',
  'https://127.0.0.1:3000',
]);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'OPTIONS'],
  }),
);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

app.use(
  session({
    name: config.session.name,
    // Logins are kept in the database because Vercel forgets memory.
    store: sessionStore,
    secret: config.session.secret,
    resave: false,
    saveUninitialized: false,
   cookie: {
  httpOnly: true,
  sameSite: process.env.VERCEL ? 'none' : 'lax',
  secure: config.security.secureCookie,
  maxAge: config.session.maxAgeMs,
},
  }),
);

app.use(
  fileUpload({
    limits: { fileSize: MAX_BYTES },
    useTempFiles: false,
    abortOnLimit: false,
    createParentPath: false,
  }),
);

if (config.security.dev) {
  app.use((req, res, next) => {
    const started = Date.now();
    res.on('finish', () => {
      console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - started}ms`);
    });
    next();
  });
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

app.get('/media/posts/:name', (req, res, next) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  sendImage(res, 'posts', req.params.name)
    .then((found) => found || next())
    .catch(next);
});

// Vercel has no always-running timer, so expiry runs when the site is used.
let lastExpiry = 0;
if (process.env.VERCEL) {
  app.use('/api', async (req, res, next) => {
    if (Date.now() - lastExpiry > 15000) {
      lastExpiry = Date.now();
      try {
        await runExpiry();
      } catch (err) {
        console.error('[expiry] failed:', err.message);
      }
    }
    next();
  });
}

app.use('/api/ai', aiRoutes);

app.use('/api', authRoutes);
app.use('/api', receiverRoutes);
app.use('/api', hallRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/leaderboard', leaderboardRoutes);

app.use('/api', notFound);

// Serve the website from the same address as the API.
app.use(express.static(require('path').join(__dirname, '..', 'public'), { extensions: ['html'] }));
app.use(notFound);
app.use(errorHandler);

if (!process.env.VERCEL) {
  app.listen(config.port, () => {
    console.log(`FoodZone running on http://localhost:${config.port}`);
    if (config.jobs.enabled) startExpiryJob();
  });
}

module.exports = app;
