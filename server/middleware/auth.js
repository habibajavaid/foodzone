'use strict';

const { HttpError } = require('../helpers');

function requireAuth(req, res, next) {
  if (!req.session || !req.session.role) {
    return next(new HttpError(401, 'Please sign in to continue'));
  }
  return next();
}

function requireRole(role) {
  return function roleGuard(req, res, next) {
    if (!req.session || !req.session.role) {
      return next(new HttpError(401, 'Please sign in to continue'));
    }
    if (req.session.role !== role) {
      return next(new HttpError(403, 'You do not have access to this action'));
    }
    return next();
  };
}

module.exports = { requireAuth, requireRole };
