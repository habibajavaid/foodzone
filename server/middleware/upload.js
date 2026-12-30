'use strict';

const path = require('path');
const crypto = require('crypto');
const { HttpError } = require('../helpers');
const { query } = require('../db');

const MAX_BYTES = 4 * 1024 * 1024;
const DIRS = { posts: 'posts', proofs: 'proofs' };

function sniffKind(buffer) {
  if (!buffer || buffer.length < 8) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((byte, index) => buffer[index] === byte)) return 'png';
  return null;
}

/**
 * Validates a single express-fileupload file, then saves it under a UUID name.
 * kind: 'posts' | 'proofs'
 */
async function saveImage(file, kind) {
  if (!file || Array.isArray(file)) {
    throw new HttpError(400, 'An image file is required');
  }
  if (!DIRS[kind]) throw new HttpError(400, 'Unknown upload type');

  if (file.truncated || file.size > MAX_BYTES) {
    throw new HttpError(400, 'Image must be 4 MB or smaller');
  }

  const originalExt = path.extname(String(file.name || '')).toLowerCase();
  if (!['.jpg', '.jpeg', '.png'].includes(originalExt)) {
    throw new HttpError(400, 'Only JPG and PNG images are allowed');
  }

  const buffer = file.data;
  if (!buffer || !buffer.length) {
    throw new HttpError(400, 'The uploaded image is empty');
  }
  if (buffer.length > MAX_BYTES) {
    throw new HttpError(400, 'Image must be 4 MB or smaller');
  }

  const kindByContent = sniffKind(buffer);
  if (!kindByContent) {
    throw new HttpError(400, 'The file content is not a valid JPG or PNG image');
  }

  const extByContent = kindByContent === 'png' ? '.png' : '.jpg';
  const extMatches =
    (kindByContent === 'jpg' && ['.jpg', '.jpeg'].includes(originalExt)) ||
    (kindByContent === 'png' && originalExt === '.png');
  if (!extMatches) {
    throw new HttpError(400, 'The file extension does not match the image content');
  }

  const filename = `${crypto.randomUUID()}${extByContent}`;
  // Vercel cannot keep files on disk, so photos are stored in the database.
  try {
    await query('INSERT INTO images (name, kind, data) VALUES (?, ?, ?)', [filename, kind, buffer]);
  } catch (err) {
    throw new HttpError(500, 'Could not save the uploaded image');
  }

  return filename;
}

async function removeImage(kind, filename) {
  if (!filename || !DIRS[kind]) return;
  try {
    await query('UPDATE images SET is_deleted = 1 WHERE name = ? AND kind = ?', [filename, kind]);
  } catch (err) {
    // Best-effort cleanup only.
  }
}

/** Sends a stored photo. Returns false when there is none. */
async function sendImage(res, kind, name) {
  const rows = await query('SELECT data FROM images WHERE name = ? AND kind = ? AND is_deleted = 0 LIMIT 1', [name, kind]);
  if (!rows.length) return false;
  res.type(path.extname(name)).send(rows[0].data);
  return true;
}

module.exports = {
  MAX_BYTES,
  saveImage,
  removeImage,
  sendImage,
};
