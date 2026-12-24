'use strict';

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { HttpError } = require('../helpers');

const MAX_BYTES = 5 * 1024 * 1024;
const UPLOAD_ROOT = path.join(__dirname, '..', '..', 'uploads');

const DIRS = {
  posts: path.join(UPLOAD_ROOT, 'posts'),
  proofs: path.join(UPLOAD_ROOT, 'proofs'),
};

function ensureUploadDirs() {
  for (const dir of Object.values(DIRS)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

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
    throw new HttpError(400, 'Image must be 5 MB or smaller');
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
    throw new HttpError(400, 'Image must be 5 MB or smaller');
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
  const destination = path.join(DIRS[kind], filename);

  try {
    await file.mv(destination);
  } catch (err) {
    throw new HttpError(500, 'Could not save the uploaded image');
  }

  return filename;
}

async function removeImage(kind, filename) {
  if (!filename || !DIRS[kind]) return;
  try {
    await fsp.unlink(path.join(DIRS[kind], path.basename(filename)));
  } catch (err) {
    // Best-effort cleanup only.
  }
}

module.exports = {
  MAX_BYTES,
  UPLOAD_ROOT,
  DIRS,
  ensureUploadDirs,
  saveImage,
  removeImage,
};
