'use strict';

const { withTransaction, connectionQuery } = require('../db');
const config = require('../../config');

/**
 * One pass of the expiry job. Safe to run repeatedly:
 * every state change is a conditional UPDATE checked by rowcount.
 */
async function runExpiry() {
  return withTransaction(
    async (connection) => {
      // MariaDB 10.4 (XAMPP) does not support SKIP LOCKED. MySQL 8 does, but
      // this job is single-instance, so a plain FOR UPDATE is safe here.
      const expiredRows = await connectionQuery(
        connection,
        `SELECT id, post_id, receiver_id, plates
           FROM reservations
          WHERE status = 'reserved' AND expires_at <= UTC_TIMESTAMP()
          ORDER BY id
          FOR UPDATE`,
      );

      let expiredReservations = 0;
      let returnedPlates = 0;
      let suspendedReceivers = 0;

      for (const reservation of expiredRows) {
        const updated = await connectionQuery(
          connection,
          `UPDATE reservations
              SET status = 'expired'
            WHERE id = ? AND status = 'reserved'`,
          [reservation.id],
        );

        if (updated.affectedRows !== 1) continue;

        expiredReservations += 1;

        await connectionQuery(
          connection,
          `UPDATE posts
              SET plates_available = LEAST(plates_total, plates_available + ?)
            WHERE id = ?`,
          [reservation.plates, reservation.post_id],
        );
        returnedPlates += Number(reservation.plates);

        await connectionQuery(
          connection,
          `UPDATE users
              SET strikes = LEAST(3, strikes + 1)
            WHERE id = ? AND role = 'receiver'`,
          [reservation.receiver_id],
        );

        // Separate statement on purpose: MySQL evaluates SET assignments
        // left-to-right, so combining this with the strike increment would
        // read the already-incremented value.
        await connectionQuery(
          connection,
          `UPDATE users
              SET suspended = 1
            WHERE id = ? AND role = 'receiver' AND strikes >= 3`,
          [reservation.receiver_id],
        );

        const receiverRows = await connectionQuery(
          connection,
          'SELECT strikes, suspended FROM users WHERE id = ? LIMIT 1',
          [reservation.receiver_id],
        );
        const receiver = receiverRows[0];

        if (receiver && receiver.suspended) {
          const flagInsert = await connectionQuery(
            connection,
            `INSERT INTO abuse_flags (kind, receiver_id, reason, status, created_at)
             SELECT 'receiver', ?::int, 'Automatically suspended after 3 missed pickups.',
                    'open', UTC_TIMESTAMP()
              FROM DUAL
              WHERE NOT EXISTS (
                SELECT 1 FROM abuse_flags
                 WHERE kind = 'receiver' AND receiver_id = ? AND status = 'open'
              )`,
            [reservation.receiver_id, reservation.receiver_id],
          );
          if (flagInsert.affectedRows === 1) {
            suspendedReceivers += 1;
          }
        }
      }

      const closed = await connectionQuery(
        connection,
        `UPDATE posts
            SET status = 'closed'
          WHERE status = 'live' AND expires_at <= UTC_TIMESTAMP()`,
      );

      return {
        expired_reservations: expiredReservations,
        returned_plates: returnedPlates,
        suspended_receivers: suspendedReceivers,
        closed_posts: closed.affectedRows,
      };
    },
    { retries: 2 },
  );
}

let intervalHandle = null;
let running = false;

function startExpiryJob() {
  if (intervalHandle) return intervalHandle;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const summary = await runExpiry();
      if (
        summary.expired_reservations ||
        summary.suspended_receivers ||
        summary.closed_posts
      ) {
        console.log(
          `[expiry] expired=${summary.expired_reservations} returned=${summary.returned_plates} ` +
            `suspended=${summary.suspended_receivers} closed=${summary.closed_posts}`,
        );
      }
    } catch (err) {
      console.error('[expiry] job failed:', err.message);
    } finally {
      running = false;
    }
  };

  tick();
  intervalHandle = setInterval(tick, config.jobs.expiryIntervalMs);
  console.log(`[expiry] job started (every ${config.jobs.expiryIntervalMs / 1000}s)`);
  return intervalHandle;
}

function stopExpiryJob() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}

module.exports = { runExpiry, startExpiryJob, stopExpiryJob };
