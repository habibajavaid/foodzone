'use strict';

// PostgreSQL (Neon) layer. Routes keep using "?" placeholders.
const { Pool, types } = require('pg');
const config = require('../config');

// Times are stored in UTC; counts and decimals come back as numbers.
types.setTypeParser(1114, (value) => new Date(`${value.replace(' ', 'T')}Z`));
types.setTypeParser(20, Number);
types.setTypeParser(1700, Number);

const rawUrl = config.databaseUrl || '';
const databaseUrl = rawUrl.replace('sslmode=require', 'sslmode=verify-full');

const pool = new Pool({
  connectionString: databaseUrl,
  max: 3,
});
pool.on('error', (err) => console.error('[db]', err.message));

const TABLES_WITH_ID = /^\s*INSERT\s+INTO\s+(users|halls|otp_codes|posts|reservations|abuse_flags)\b/i;

function translate(sql) {
  let text = sql
    .replace(/UTC_TIMESTAMP\(\)/g, 'utc_now()')
    .replace(/DATE_ADD\(utc_now\(\),\s*INTERVAL (\?|\d+) MINUTE\)/g, '(utc_now() + INTERVAL $1 MINUTE)')
    .replace(/INTERVAL \? MINUTE/g, "(?::int * interval '1 minute')")
    .replace(/INTERVAL (\d+) MINUTE/g, "interval '$1 minute'")
    .replace(/\s+FROM DUAL\b/g, '');
  let n = 0;
  text = text.replace(/\?/g, () => `$${++n}`);
  if (TABLES_WITH_ID.test(text)) text += ' RETURNING id';
  return text;
}

// Gives errors the codes that the rest of the app already checks for.
function mapError(err) {
  if (err.code === '23505') err.code = 'ER_DUP_ENTRY';
  else if (err.code === '40P01' || err.code === '40001') err.code = 'ER_LOCK_DEADLOCK';
  else if (err.code === '55P03') err.code = 'ER_LOCK_WAIT_TIMEOUT';
  else if (err.code === 'P0001') {
    err.code = 'ER_SIGNAL_EXCEPTION';
    err.sqlMessage = err.message;
  }
  return err;
}

async function run(client, sql, params) {
  try {
    const result = await client.query(translate(sql), params);
    if (result.command === 'SELECT') return result.rows;
    return { affectedRows: result.rowCount, insertId: result.rows[0] && result.rows[0].id };
  } catch (err) {
    throw mapError(err);
  }
}

const query = (sql, params = []) => run(pool, sql, params);
const connectionQuery = (connection, sql, params = []) => run(connection, sql, params);

function isRetryableLockError(err) {
  return Boolean(err) && (err.code === 'ER_LOCK_DEADLOCK' || err.code === 'ER_LOCK_WAIT_TIMEOUT');
}

/** Runs fn(connection) inside a transaction, retrying lock errors. */
async function withTransaction(fn, { retries = 0 } = {}) {
  let attempt = 0;

  for (;;) {
    const connection = await pool.connect();
    try {
      await connection.query('BEGIN');
      const result = await fn(connection);
      await connection.query('COMMIT');
      return result;
    } catch (err) {
      await connection.query('ROLLBACK').catch(() => {});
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

module.exports = { pool, query, connectionQuery, withTransaction, isRetryableLockError };
