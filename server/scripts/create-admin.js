#!/usr/bin/env node
'use strict';

const { query, closePool } = require('../db');
const { sha256 } = require('../helpers');

async function main() {
  const username = String(process.argv[2] || '').trim();
  const password = String(process.argv[3] || '');

  if (!username || !password) {
    console.error('Usage: node server/scripts/create-admin.js <username> <password>');
    console.error('Example: node server/scripts/create-admin.js admin ChangeMe123');
    process.exitCode = 1;
    return;
  }

  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
    console.error('Username must be 3-40 characters (letters, numbers, dot, dash, underscore).');
    process.exitCode = 1;
    return;
  }

  if (password.length < 8) {
    console.error('Password must be at least 8 characters.');
    process.exitCode = 1;
    return;
  }

  const passwordHash = sha256(password);

  await query(
    `INSERT INTO users (role, username, password_hash)
     VALUES ('admin', ?, ?)
     ON DUPLICATE KEY UPDATE
       role = 'admin',
       password_hash = VALUES(password_hash),
       phone = NULL,
       first_name = NULL`,
    [username, passwordHash],
  );

  console.log(`Admin "${username}" is ready. Sign in with the username and password you supplied.`);
}

main()
  .catch((err) => {
    console.error('Could not create admin:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
