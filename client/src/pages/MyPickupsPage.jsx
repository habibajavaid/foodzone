import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, mediaUrl } from '../api';
import {
  formatDate,
  formatDateTime,
  formatTime,
  platesLabel,
  statusLabel,
  statusTone,
} from '../format';
import {
  Badge,
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
  Stat,
} from '../components/Ui.jsx';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'collected', label: 'Collected' },
  { id: 'reserved', label: 'Reserved' },
  { id: 'expired', label: 'Expired' },
  { id: 'cancelled', label: 'Cancelled' },
];

export default function MyPickupsPage({ navigate, notify, refreshMe }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [flagFor, setFlagFor] = useState(null);
  const [flagReason, setFlagReason] = useState('');
  const [flagBusy, setFlagBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.getPickups();
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const totals = useMemo(() => {
    const pickups = data?.pickups || [];
    const collected = pickups.filter((item) => item.status === 'collected');
    const plates = collected.reduce((sum, item) => sum + Number(item.plates), 0);
    return {
      collectedCount: collected.length,
      plates,
      total: pickups.length,
      reserved: pickups.filter((item) => item.status === 'reserved').length,
    };
  }, [data]);

  const filtered = useMemo(() => {
    const pickups = data?.pickups || [];
    if (filter === 'all') return pickups;
    return pickups.filter((item) => item.status === filter);
  }, [data, filter]);

  const submitFlag = async (event, pickup) => {
    event.preventDefault();
    if (flagReason.trim().length < 3) {
      notify('Describe the problem in a few words.', 'error');
      return;
    }
    setFlagBusy(true);
    try {
      await api.flagPost(pickup.post.id, flagReason.trim());
      notify('Report sent to the admin for review.', 'success');
      setFlagFor(null);
      setFlagReason('');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setFlagBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="page page--narrow">
        <Loading label="Loading your pickup history..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page page--narrow">
        <ErrorState message={error} onRetry={load} title="Could not load your history" />
      </div>
    );
  }

  const user = data.user;
  const suspended = user.suspended;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Receiver record"
        title="My pickups"
        subtitle="Every reservation, its outcome, and how close you are to a suspension. Reliability keeps the system fair."
        actions={
          <button type="button" className="btn btn--secondary btn--sm" onClick={load}>
            Refresh
          </button>
        }
      />

      <div className="stat-grid">
        <Stat label="Meals collected" value={totals.plates} hint="plates confirmed" tone="green" />
        <Stat label="Pickups completed" value={totals.collectedCount} hint={`${totals.total} reservations total`} />
        <Stat
          label="Strikes"
          value={`${user.strikes} / 3`}
          hint={suspended ? 'account suspended' : user.strikes === 2 ? 'one more suspends you' : 'missed pickups'}
          tone={suspended ? 'red' : user.strikes > 0 ? 'amber' : 'plain'}
        />
        <Stat label="Active now" value={totals.reserved} hint="reservation holding plates" />
      </div>

      <section className={`strike-board ${suspended ? 'strike-board--danger' : user.strikes > 0 ? 'strike-board--warn' : ''}`}>
        <div>
          <h3>Reliability board</h3>
          <p>
            Each expired reservation adds one strike. At three, reserving locks until an admin
            reactivates you and resets the count.
          </p>
        </div>
        <div className="strike-dots" aria-label={`${user.strikes} of 3 strikes`}>
          {[0, 1, 2].map((index) => (
            <span key={index} className={index < user.strikes ? 'is-filled' : ''} />
          ))}
        </div>
        {suspended && (
          <p className="inline-alert inline-alert--danger">
            Your account is suspended. Contact an admin to reactivate it.
          </p>
        )}
      </section>

      <div className="filter-row" role="tablist" aria-label="Filter pickups">
        {FILTERS.map((item) => {
          const count =
            item.id === 'all'
              ? data.pickups.length
              : data.pickups.filter((pickup) => pickup.status === item.id).length;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              className={`filter-chip ${filter === item.id ? 'is-active' : ''}`}
              onClick={() => setFilter(item.id)}
            >
              {item.label} <span>{count}</span>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={data.pickups.length === 0 ? 'No reservations yet' : `No ${filter} pickups`}
          action={
            <button type="button" className="btn btn--primary btn--sm" onClick={() => navigate('feed')}>
              Find food now
            </button>
          }
        >
          {data.pickups.length === 0
            ? 'When you reserve surplus food, it appears here with its pickup outcome.'
            : 'Switch the filter to see your other reservations.'}
        </EmptyState>
      ) : (
        <div className="history-list">
          {filtered.map((pickup) => {
            const photo = mediaUrl(pickup.post.photo);
            const canFlag =
              (pickup.status === 'reserved' || pickup.status === 'collected') && pickup.post.status !== 'removed';
            return (
              <article className="history-row" key={pickup.id}>
                <div className="history-row__photo">
                  {photo ? (
                    <img src={photo} alt={pickup.post.food_type} loading="lazy" />
                  ) : (
                    <span>{pickup.post.food_type.slice(0, 1)}</span>
                  )}
                </div>

                <div className="history-row__body">
                  <div className="history-row__head">
                    <div>
                      <h3>{pickup.post.food_type}</h3>
                      <p className="muted">
                        {pickup.hall.name} &middot; {pickup.hall.address}
                      </p>
                    </div>
                    <Badge tone={statusTone(pickup.status)}>{statusLabel(pickup.status)}</Badge>
                  </div>

                  <div className="history-row__meta">
                    <span>
                      <strong>{platesLabel(pickup.plates)}</strong>
                    </span>
                    <span>Reserved {formatDateTime(pickup.created_at)}</span>
                    {pickup.status === 'reserved' && (
                      <span>Collect by {formatTime(pickup.expires_at)}</span>
                    )}
                    {pickup.collected_at && (
                      <span>Collected {formatDate(pickup.collected_at)}</span>
                    )}
                    {pickup.points_awarded && <span>Earned {pickup.plates} hall points</span>}
                  </div>

                  <div className="history-row__actions">
                    {pickup.status === 'reserved' && (
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => navigate('pickup')}
                      >
                        Open active pickup
                      </button>
                    )}
                    {canFlag && (
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => {
                          setFlagFor(flagFor === pickup.id ? null : pickup.id);
                          setFlagReason('');
                        }}
                      >
                        {flagFor === pickup.id ? 'Close report' : 'Report a problem'}
                      </button>
                    )}
                  </div>

                  {flagFor === pickup.id && (
                    <form className="flag-form" onSubmit={(event) => submitFlag(event, pickup)}>
                      <label className="field">
                        <span>What went wrong?</span>
                        <textarea
                          value={flagReason}
                          onChange={(event) => setFlagReason(event.target.value)}
                          rows={3}
                          maxLength={500}
                          placeholder="Photo did not match the food, food was not as described, or another problem..."
                          required
                        />
                      </label>
                      <div className="row-actions">
                        <button type="submit" className="btn btn--danger btn--sm" disabled={flagBusy}>
                          {flagBusy ? 'Sending...' : 'Send report'}
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => setFlagFor(null)}
                          disabled={flagBusy}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
