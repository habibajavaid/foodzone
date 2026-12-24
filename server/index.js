'use strict';

const express = require('express');
const session = require('express-session');
const cors = require('cors');
const fileUpload = require('express-fileupload');

const config = require('../config');
const { ensureUploadDirs, MAX_BYTES, DIRS } = require('./middleware/upload');
const { notFound, errorHandler } = require('./middleware/errors');
const { startExpiryJob } = require('./jobs/expiry');

const authRoutes = require('./routes/auth');
const receiverRoutes = require('./routes/receiver');
const hallRoutes = require('./routes/hall');
const adminRoutes = require('./routes/admin');
const leaderboardRoutes = require('./routes/leaderboard');

ensureUploadDirs();

const app = express();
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
    secret: config.session.secret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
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

app.use(
  '/media/posts',
  express.static(DIRS.posts, {
    index: false,
    dotfiles: 'deny',
    maxAge: '1h',
    setHeaders(res) {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  }),
);

app.use('/api', authRoutes);
app.use('/api', receiverRoutes);
app.use('/api', hallRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/leaderboard', leaderboardRoutes);

app.use('/api', notFound);
app.use(notFound);
app.use(errorHandler);

const server = app.listen(config.port, () => {
  console.log(`FoodZone API running on http://localhost:${config.port}`);
  if (config.security.dev) {
    console.log('Dev mode: OTP codes are printed in this console.');
  }
  if (config.jobs.enabled) startExpiryJob();
});

process.on('SIGINT', () => {
  server.close(() => process.exit(0));
});

module.exports = app;
