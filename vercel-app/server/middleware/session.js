'use strict';

const config = require('../../config');

const RECEIVER_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const STAFF_SESSION_MS = 8 * 60 * 60 * 1000;

function establishSession(req, data, maxAgeMs) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((regenErr) => {
      if (regenErr) {
        reject(regenErr);
        return;
      }
      Object.assign(req.session, data);
      req.session.cookie.maxAge = maxAgeMs;
      req.session.cookie.httpOnly = true;
      req.session.cookie.sameSite = 'lax';
      req.session.cookie.secure = config.security.secureCookie;
      req.session.save((saveErr) => (saveErr ? reject(saveErr) : resolve()));
    });
  });
}

module.exports = { establishSession, RECEIVER_SESSION_MS, STAFF_SESSION_MS };
