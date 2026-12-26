import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { formatDate } from '../format';
import {
  Badge,
  ErrorState,
  Loading,
  PageHeader,
  Stat,
} from '../components/Ui.jsx';

export default function AdminPage({ navigate, notify }) {
  const [pending, setPending] = useState([]);
  const [suspended, setSuspended] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [pendingData, suspendedData] = await Promise.all([
        api.getPendingHalls(),
        api.getSuspendedReceivers(),
      ]);
      setPending(pendingData.halls);
      setSuspended(suspendedData.receivers);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const decideHall = async (hall, decision) => {
    if (decision === 'reject' && !window.confirm(`Reject ${hall.name}? They will not be able to post food.`)) {
      return;
    }
    setBusy(`${decision}-${hall.id}`);
    try {
      await api[decision === 'approve' ? 'approveHall' : 'rejectHall'](hall.id);
      notify(`${hall.name} ${decision === 'approve' ? 'approved' : 'rejected'}.`, 'success');
      setPending((rows) => rows.filter((row) => row.id !== hall.id));
    } catch (err) {
      notify(err.message, 'error');
      load();
    } finally {
      setBusy('');
    }
  };

  const reactivate = async (receiver) => {
    setBusy(`reactivate-${receiver.id}`);
    try {
      await api.reactivateReceiver(receiver.id);
      notify(`${receiver.first_name} reactivated. Strikes reset to zero.`, 'success');
      setSuspended((rows) => rows.filter((row) => row.id !== receiver.id));
    } catch (err) {
      notify(err.message, 'error');
      load();
    } finally {
      setBusy('');
    }
  };

  const totals = useMemo(
    () => ({
      pending: pending.length,
      suspended: suspended.length,
      openFlags: suspended.reduce((sum, row) => sum + Number(row.open_flags), 0),
    }),
    [pending, suspended]
  );

  if (loading) {
    return (
      <div className="page page--narrow">
        <Loading label="Loading admin queues..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page page--narrow">
        <ErrorState message={error} onRetry={load} title="Admin data did not load" />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Admin console"
        title="Keep the food safe and the system fair"
        subtitle="Approve halls, watch suspended receivers, and route abuse reports. Phone numbers stay masked."
        actions={
          <div className="row-actions">
            <button type="button" className="btn btn--secondary btn--sm" onClick={load}>
              Refresh
            </button>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => navigate('abuse')}>
              Abuse review
            </button>
          </div>
        }
      />

      <div className="stat-grid">
        <Stat label="Halls waiting" value={totals.pending} hint="need approval" tone={totals.pending ? 'amber' : 'plain'} />
        <Stat label="Suspended receivers" value={totals.suspended} hint="3 missed pickups" tone={totals.suspended ? 'red' : 'plain'} />
        <Stat label="Open receiver flags" value={totals.openFlags} hint="from auto-suspension" />
        <Stat label="Privacy mode" value="Masked" hint="phones hidden in admin lists" tone="green" />
      </div>

      <div className="split-grid">
        <section className="panel">
          <div className="panel__head">
            <div>
              <h2>Pending halls</h2>
              <p className="muted">Check the name, address, and phone before approving. New halls cannot post until approved.</p>
            </div>
            <Badge tone="warning">{pending.length}</Badge>
          </div>

          {pending.length === 0 ? (
            <div className="inline-empty">No hall applications waiting. The queue is clear.</div>
          ) : (
            <div className="admin-list">
              {pending.map((hall) => (
                <article className="admin-item" key={hall.id}>
                  <div className="admin-item__body">
                    <div className="admin-item__head">
                      <h3>{hall.name}</h3>
                      <Badge tone="warning">Pending</Badge>
                    </div>
                    <p>{hall.address}</p>
                    <div className="admin-item__meta">
                      <span>Phone {hall.phone}</span>
                      <span>Applied {formatDate(hall.created_at)}</span>
                      <span>
                        Pin {hall.lat.toFixed(4)}, {hall.lng.toFixed(4)}
                      </span>
                    </div>
                  </div>
                  <div className="admin-item__actions">
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      onClick={() => decideHall(hall, 'approve')}
                      disabled={busy === `approve-${hall.id}`}
                    >
                      {busy === `approve-${hall.id}` ? 'Approving...' : 'Approve'}
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => decideHall(hall, 'reject')}
                      disabled={busy === `reject-${hall.id}`}
                    >
                      {busy === `reject-${hall.id}` ? 'Rejecting...' : 'Reject'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel__head">
            <div>
              <h2>Suspended receivers</h2>
              <p className="muted">Three missed pickups suspends an account automatically. Reactivating resets strikes to zero.</p>
            </div>
            <Badge tone="danger">{suspended.length}</Badge>
          </div>

          {suspended.length === 0 ? (
            <div className="inline-empty">No suspended receivers. Everyone is collecting their plates.</div>
          ) : (
            <div className="admin-list">
              {suspended.map((receiver) => (
                <article className="admin-item" key={receiver.id}>
                  <div className="admin-item__avatar">{receiver.first_name.slice(0, 1)}</div>
                  <div className="admin-item__body">
                    <div className="admin-item__head">
                      <h3>{receiver.first_name}</h3>
                      <Badge tone="danger">Suspended</Badge>
                    </div>
                    <div className="admin-item__meta">
                      <span>Phone {receiver.phone}</span>
                      <span>{receiver.strikes} strikes</span>
                      <span>{receiver.open_flags} open flags</span>
                      <span>Joined {formatDate(receiver.created_at)}</span>
                    </div>
                  </div>
                  <div className="admin-item__actions">
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      onClick={() => reactivate(receiver)}
                      disabled={busy === `reactivate-${receiver.id}`}
                    >
                      {busy === `reactivate-${receiver.id}` ? 'Reactivating...' : 'Reactivate'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
