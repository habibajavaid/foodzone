import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, mediaUrl } from '../api';
import { formatDateTime, statusLabel, statusTone } from '../format';
import {
  Badge,
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
  Stat,
} from '../components/Ui.jsx';

const FILTERS = [
  { id: 'all', label: 'All flags' },
  { id: 'post', label: 'Food posts' },
  { id: 'receiver', label: 'Receivers' },
];

export default function AbuseReviewPage({ navigate, notify }) {
  const [flags, setFlags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getAbuseFlags();
      setFlags(data.flags);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const removePost = async (flag) => {
    if (!window.confirm(`Remove "${flag.post.food_type}" from ${flag.post.hall_name}? Active reservations will be cancelled.`)) {
      return;
    }
    setBusy(`remove-${flag.id}`);
    try {
      await api.removePost(flag.post.id);
      notify('Post removed and its open flags resolved.', 'success');
      await load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const dismiss = async (flag) => {
    setBusy(`dismiss-${flag.id}`);
    try {
      await api.dismissFlag(flag.id);
      notify('Flag dismissed.', 'info');
      setFlags((rows) => rows.filter((row) => row.id !== flag.id));
    } catch (err) {
      notify(err.message, 'error');
      load();
    } finally {
      setBusy('');
    }
  };

  const reactivate = async (flag) => {
    setBusy(`reactivate-${flag.id}`);
    try {
      await api.reactivateReceiver(flag.receiver.id);
      notify(`${flag.receiver.first_name} reactivated. Strikes reset and the flag was actioned.`, 'success');
      await load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const counts = useMemo(
    () => ({
      post: flags.filter((flag) => flag.kind === 'post').length,
      receiver: flags.filter((flag) => flag.kind === 'receiver').length,
    }),
    [flags]
  );

  const visible = filter === 'all' ? flags : flags.filter((flag) => flag.kind === filter);

  if (loading) {
    return (
      <div className="page page--narrow">
        <Loading label="Loading abuse flags..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page page--narrow">
        <ErrorState message={error} onRetry={load} title="Flags did not load" />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Abuse review"
        title="Flags from the field"
        subtitle="Receivers report photo mismatches and food that was not as described. Auto-flags appear when a pickup is missed three times."
        actions={
          <div className="row-actions">
            <button type="button" className="btn btn--secondary btn--sm" onClick={load}>
              Refresh
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('admin')}>
              Admin console
            </button>
          </div>
        }
      />

      <div className="stat-grid">
        <Stat label="Open flags" value={flags.length} hint="awaiting a decision" tone={flags.length ? 'amber' : 'plain'} />
        <Stat label="Post reports" value={counts.post} hint="photo or food mismatch" />
        <Stat label="Receiver flags" value={counts.receiver} hint="from missed-pickup suspensions" tone={counts.receiver ? 'red' : 'plain'} />
        <Stat label="Proof access" value="Admin only" hint="private pickup photos" tone="green" />
      </div>

      <div className="filter-row" role="tablist" aria-label="Filter abuse flags">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={filter === item.id}
            className={`filter-chip ${filter === item.id ? 'is-active' : ''}`}
            onClick={() => setFilter(item.id)}
          >
            {item.label} <span>{item.id === 'all' ? flags.length : counts[item.id]}</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState title={flags.length === 0 ? 'No open flags' : 'No flags of this kind'}>
          {flags.length === 0
            ? 'Reports from receivers and automatic suspension flags will land here.'
            : 'Switch the filter to review the other flags.'}
        </EmptyState>
      ) : (
        <div className="flag-list">
          {visible.map((flag) => {
            const postPhoto = flag.post ? mediaUrl(flag.post.photo) : null;
            const proofUrl = flag.proof_photo ? mediaUrl(flag.proof_photo) : null;
            return (
              <article className="flag-card" key={flag.id}>
                <div className="flag-card__media">
                  {flag.kind === 'post' && postPhoto ? (
                    <img src={postPhoto} alt={flag.post.food_type} loading="lazy" />
                  ) : (
                    <div className="flag-card__fallback">
                      {flag.kind === 'post' ? 'P' : 'R'}
                    </div>
                  )}
                  <Badge tone={flag.kind === 'post' ? 'warning' : 'danger'}>
                    {flag.kind === 'post' ? 'Food post' : 'Receiver'}
                  </Badge>
                </div>

                <div className="flag-card__body">
                  <div className="flag-card__head">
                    <div>
                      <h3>
                        {flag.kind === 'post'
                          ? `${flag.post?.food_type || 'Removed post'} at ${flag.post?.hall_name || 'unknown hall'}`
                          : `${flag.receiver?.first_name || 'Receiver'} - missed pickups`}
                      </h3>
                      <p className="muted">
                        Flag #{flag.id} &middot; {formatDateTime(flag.created_at)}
                        {flag.flagged_by_first_name && ` &middot; reported by ${flag.flagged_by_first_name}`}
                      </p>
                    </div>
                    {flag.kind === 'post' && flag.post && (
                      <Badge tone={statusTone(flag.post.status)}>{statusLabel(flag.post.status)}</Badge>
                    )}
                    {flag.kind === 'receiver' && (
                      <Badge tone={flag.receiver?.suspended ? 'danger' : 'neutral'}>
                        {flag.receiver?.suspended ? 'Suspended' : 'Active'}
                      </Badge>
                    )}
                  </div>

                  <blockquote className="flag-reason">
                    {flag.kind === 'post' ? flag.reason : `Automatically flagged: ${flag.reason}`}
                  </blockquote>

                  {flag.kind === 'receiver' && flag.receiver && (
                    <div className="flag-meta">
                      <span>Phone {flag.receiver.phone}</span>
                      <span>{flag.receiver.suspended ? 'Suspended account' : 'Active account'}</span>
                    </div>
                  )}

                  {flag.kind === 'post' && (
                    <div className="flag-meta">
                      {proofUrl ? (
                        <a href={proofUrl} target="_blank" rel="noreferrer noopener">
                          View reporter&apos;s pickup proof
                        </a>
                      ) : (
                        <span>No proof photo attached</span>
                      )}
                    </div>
                  )}

                  <div className="flag-card__actions">
                    {flag.kind === 'post' && flag.post && flag.post.status !== 'removed' && (
                      <button
                        type="button"
                        className="btn btn--danger btn--sm"
                        onClick={() => removePost(flag)}
                        disabled={busy === `remove-${flag.id}`}
                      >
                        {busy === `remove-${flag.id}` ? 'Removing...' : 'Remove post'}
                      </button>
                    )}
                    {flag.kind === 'receiver' && flag.receiver?.suspended && (
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={() => reactivate(flag)}
                        disabled={busy === `reactivate-${flag.id}`}
                      >
                        {busy === `reactivate-${flag.id}` ? 'Reactivating...' : 'Reactivate receiver'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => dismiss(flag)}
                      disabled={busy === `dismiss-${flag.id}`}
                    >
                      {busy === `dismiss-${flag.id}` ? 'Dismissing...' : 'Dismiss flag'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
