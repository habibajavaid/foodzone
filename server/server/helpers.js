'use strict';

const crypto = require('crypto');
const config = require('../config');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function asyncHandler(handler) {
  return function wrapped(req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function hashOtp(phone, code) {
  return sha256(`${phone}:${code}:${config.security.otpSecret}`);
}

function hashesMatch(a, b) {
  const left = Buffer.from(String(a || ''), 'utf8');
  const right = Buffer.from(String(b || ''), 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

/**
 * Normalizes Pakistani mobile numbers to 03XXXXXXXXX (11 digits).
 * Accepts +92..., 0092..., 92... and 03...
 */
function normalizePhone(raw) {
  let phone = String(raw || '').replace(/[\s\-().]/g, '');
  if (phone.startsWith('+92')) phone = `0${phone.slice(3)}`;
  else if (phone.startsWith('0092')) phone = `0${phone.slice(4)}`;
  else if (phone.startsWith('92') && phone.length === 12) phone = `0${phone.slice(2)}`;
  return phone;
}

function isValidPhone(phone) {
  return /^03\d{9}$/.test(phone);
}

function maskPhone(phone) {
  const value = String(phone || '');
  if (value.length < 6) return '********';
  return `${value.slice(0, 3)}${'*'.repeat(value.length - 6)}${value.slice(-3)}`;
}

function toMysqlUtc(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function parsePositiveInt(value) {
  if (value === undefined || value === null || value === '') return null;
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) return null;
  const number = Number(text);
  if (!Number.isSafeInteger(number) || number < 1) return null;
  return number;
}

function parseCoordinate(value) {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return number;
}

function iso(date) {
  return date instanceof Date ? date.toISOString() : new Date(date).toISOString();
}

function publicPhotoPath(filename) {
  return filename ? `/media/posts/${filename}` : null;
}

function isUniqueViolation(err) {
  return err && (err.code === 'ER_DUP_ENTRY' || err.errno === 1062);
}

module.exports = {
  HttpError,
  asyncHandler,
  sha256,
  hashOtp,
  hashesMatch,
  normalizePhone,
  isValidPhone,
  maskPhone,
  toMysqlUtc,
  parsePositiveInt,
  parseCoordinate,
  iso,
  publicPhotoPath,
  isUniqueViolation,
};
