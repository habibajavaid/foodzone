// Copy this file to config.js and adjust for your machine.
// config.js is git-ignored so credentials never land in version control.

module.exports = {
  port: Number(process.env.PORT || 5000),

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'foodzone',
    connectionLimit: 10,
  },

  session: {
    // Change this to a long random string before deploying.
    secret: process.env.SESSION_SECRET || 'foodzone-dev-secret-change-me',
    name: 'foodzone.sid',
    // 30 days for receivers; hall/admin sessions are shortened at login.
    maxAgeMs: 30 * 24 * 60 * 60 * 1000,
  },

  security: {
    // Extra secret mixed into OTP hashes. Change in production.
    otpSecret: process.env.OTP_SECRET || 'foodzone-otp-dev-pepper',
    // OTP is printed to the server console only when this is true.
    dev: process.env.NODE_ENV !== 'production',
    // When NODE_ENV=production, cookies get the Secure flag.
    secureCookie: process.env.NODE_ENV === 'production',
    trustProxy: process.env.NODE_ENV === 'production',
  },

  client: {
    origin: process.env.CLIENT_ORIGIN || 'http://localhost:3000',
  },

  jobs: {
    // Expiry job interval in ms (rules: every 60 seconds).
    expiryIntervalMs: Number(process.env.EXPIRY_INTERVAL_MS || 60_000),
    enabled: process.env.EXPIRY_JOB !== 'off',
  },
};
