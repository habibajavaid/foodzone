import { useCallback, useEffect, useState } from 'react';
import { api, mediaUrl } from '../api';
import {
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

export default function HallReportPage({ me, navigate, postId }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!postId) {
      setError('No post was selected.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await api.getHallReport(postId);
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="page page--narrow">
        <Loading label="Building the post report..." />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="page page--narrow">
        <ErrorState
          message={error}
          title="Report not available"
          onRetry={load}
        />
        <div className="center">
          <button type="button" className="btn btn--primary" onClick={() => navigate('hall-live')}>
            Back to the hall dashboard
          </button>
        </div>
      </div>
    );
  }

  const { report, reservations } = data;
  const post = report.post;
  const photo = mediaUrl(post.photo);
  const collectedPercent = report.posted_plates
    ? Math.min(100, Math.round((report.collected_plates / report.posted_plates) * 100))
    : 0;

  return (
    <div className="page">
      <button type="button" className="back-link" onClick={() => navigate('hall-live')}>
        &larr; Back to the live dashboard
      </button>

      <PageHeader
        eyebrow="End-of-post report"
        title={post.food_type}
        subtitle={`${me?.name || 'Your hall'} · Posted ${formatDateTime(post.created_at)} · Pickup window ${post.pickup_window} minutes`}
        actions={<Badge tone={statusTone(report.status)}>{statusLabel(report.status)}</Badge>}
      />

      <div className="report-hero">
        <div className="report-hero__photo">
          {photo ? (
            <img src={photo} alt={post.food_type} />
          ) : (
            <div className="report-hero__fallback">{post.food_type.slice(0, 1)}</div>
          )}
        </div>
        <div className="report-hero__summary">
          <div className="report-progress">
            <div className="report-progress__labels">
              <span>Collected {collectedPercent}%</span>
              <span>
                {report.collected_plates} / {report.posted_plates} plates
              </span>
            </div>
            <div className="plate-bar__track">
              <div className="plate-bar__fill" style={{ width: `${collectedPercent}%` }} />
            </div>
          </div>
          <p className="muted">
            {report.status === 'live'
              ? `This post is still open. ${post.plates_available} plates remain available until ${formatTime(post.expires_at)}.`
              : `This post closed at ${formatDateTime(post.expires_at)}. ${report.left_over_plates} plates were never collected.`}
          </p>
          <div className="report-hero__facts">
            <div>
              <span>Cooked</span>
              <strong>{formatTime(post.cooked_at)}</strong>
            </div>
            <div>
              <span>{report.status === 'live' ? 'Closes' : 'Closed'}</span>
              <strong>{formatTime(post.expires_at)}</strong>
            </div>
            <div>
              <span>Points</span>
              <strong>{report.points_earned}</strong>
            </div>
          </div>
        </div>
      </div>

      <div className="stat-grid stat-grid--wide">
        <Stat label="Plates posted" value={report.posted_plates} hint="initial surplus" />
        <Stat label="Collected" value={report.collected_plates} hint="confirmed handovers" tone="green" />
        <Stat
          label={report.status === 'live' ? 'Still available' : 'Left over'}
          value={report.left_over_plates}
          hint={report.status === 'live' ? 'waiting on the feed' : 'went uncollected'}
          tone={report.left_over_plates > 0 ? 'amber' : 'plain'}
        />
        <Stat label="Reserved now" value={report.reserved_plates} hint="active holds" />
        <Stat label="Expired holds" value={report.expired_plates} hint="returned to pool" tone={report.expired_plates ? 'red' : 'plain'} />
        <Stat label="Cancelled" value={report.cancelled_plates} hint="returned by receivers" />
        <Stat label="Points earned" value={report.points_earned} hint="one per collected plate" tone="amber" />
      </div>

      <section className="panel">
        <div className="panel__head">
          <div>
            <h2>Reservation log</h2>
            <p className="muted">
              First names only. Phone numbers stay private; admins see them masked.
            </p>
          </div>
          <Badge tone="neutral">{reservations.length} total</Badge>
        </div>

        {reservations.length === 0 ? (
          <EmptyState title="No reservations for this post">
            The food stayed available but nobody reserved it. Try posting closer to the end of the
            function next time.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Receiver</th>
                  <th>Plates</th>
                  <th>Status</th>
                  <th>Reserved</th>
                  <th>Collected</th>
                  <th>Points</th>
                </tr>
              </thead>
              <tbody>
                {reservations.map((reservation) => (
                  <tr key={reservation.id}>
                    <td>
                      <strong>{reservation.receiver_first_name}</strong>
                    </td>
                    <td>{platesLabel(reservation.plates)}</td>
                    <td>
                      <Badge tone={statusTone(reservation.status)}>
                        {statusLabel(reservation.status)}
                      </Badge>
                    </td>
                    <td>{formatDateTime(reservation.created_at)}</td>
                    <td>{reservation.collected_at ? formatDateTime(reservation.collected_at) : '-'}</td>
                    <td>{reservation.status === 'collected' ? reservation.plates : 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
