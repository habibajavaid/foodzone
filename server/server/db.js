'use strict';

const mysql = require('mysql');
const config = require('../config');

const pool = mysql.createPool({
  ...config.db,
  charset: 'utf8mb4_unicode_ci',
  timezone: '+00:00',
  decimalNumbers: true,
  waitForConnections: true,
  queueLimit: 0,
});

pool.on('connection', (connection) => {
  connection.query("SET time_zone = '+00:00'");
});

function query(sql, params = []) {
  return new Promise((resolve, reject) => {
    pool.query(sql, params, (err, results) => {
      if (err) reject(err);
      else resolve(results);
    });
  });
}

function getConnection() {
  return new Promise((resolve, reject) => {
    pool.getConnection((err, connection) => {
      if (err) reject(err);
      else resolve(connection);
    });
  });
}

function connectionQuery(connection, sql, params = []) {
  return new Promise((resolve, reject) => {
    connection.query(sql, params, (err, results) => {
      if (err) reject(err);
      else resolve(results);
    });
  });
}

function begin(connection) {
  return new Promise((resolve, reject) => {
    connection.beginTransaction((err) => (err ? reject(err) : resolve()));
  });
}

function commit(connection) {
  return new Promise((resolve, reject) => {
    connection.commit((err) => (err ? reject(err) : resolve()));
  });
}

function rollback(connection) {
  return new Promise((resolve) => {
    connection.rollback(() => resolve());
  });
}

function isRetryableLockError(err) {
  return (
    err &&
    (err.code === 'ER_LOCK_DEADLOCK' ||
      err.code === 'ER_LOCK_WAIT_TIMEOUT' ||
      err.errno === 1213 ||
      err.errno === 1205)
  );
}

/**
 * Runs fn(connection) inside a transaction. Deadlocks/lock timeouts are
 * retried once, per the project rules.
 */
async function withTransaction(fn, { retries = 0 } = {}) {
  let attempt = 0;

  for (;;) {
    const connection = await getConnection();
    try {
      await begin(connection);
      const result = await fn(connection);
      await commit(connection);
      return result;
    } catch (err) {
      await rollback(connection);
      if (isRetryableLockError(err) && attempt < retries) {
        attempt += 1;
        continue;
      }
      throw err;
    } finally {
      connection.release();
    }
  }
}

function closePool() {
  return new Promise((resolve) => pool.end(() => resolve()));
}

module.exports = {
  pool,
  query,
  getConnection,
  connectionQuery,
  begin,
  commit,
  rollback,
  withTransaction,
  isRetryableLockError,
  closePool,
};
