'use strict';

const config = require('../../config');
const { HttpError } = require('../helpers');

function notFound(req, res) {
  res.status(404).json({ error: 'Not found' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (res.headersSent) return;

  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }

  const message = String(err && err.message ? err.message : '');

  if (err && (err.code === 'LIMIT_FILE_SIZE' || /file size|Too large/i.test(message))) {
    return res.status(400).json({ error: 'Image must be 5 MB or smaller' });
  }

  if (err && err.type === 'entity.too.large') {
    return res.status(400).json({ error: 'Request body is too large' });
  }

  if (err && err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }

  if (err && (err.code === 'ER_SIGNAL_EXCEPTION' || err.errno === 1644)) {
    return res.status(400).json({ error: err.sqlMessage || 'This post violates food safety rules' });
  }

  if (config.security.dev) {
    console.error('[server error]', err);
  }

  return res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

module.exports = { notFound, errorHandler };
