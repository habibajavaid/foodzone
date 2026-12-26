import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, mediaUrl } from '../api';
import {
  formatTime,
  platesLabel,
  statusLabel,
  statusTone,
} from '../format';
import Timer from '../components/Timer.jsx';
import {
  Badge,
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
  Stat,
} from '../components/Ui.jsx';

export default function HallLivePage({ navigate, notify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pollError, setPollError] = useState('');
  const [handingId, setHandingId] = useState(null);
  const inFlight = useRef(false);

  const load = useCallback(async (silent = false) => {
    if (inFlight.current) return;
    inFlight.current = true;
    if (!silent) setLoading(true);
    try {
      const result = await api.getHallPosts();
      setData(result);
      setError('');
      setPollError('');
    } catch (err) {
      if (silent) setPollError(err.message);
      else setError(err.message);
    } finally {
      inFlight.current = false;
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(false);
    const id = setInterval(() => load(true), 5000);
    return () => clearInterval(id);
  }, [load]);

  const totals = useMemo(() => {
    const posts = data?.posts || [];
    const reservations = data?.reservations || [];
    return {
      livePosts: posts.filter((post) => post.status === 'live').length,
      activeReservations: reservations.length,
      reservedPlates: reservations.reduce((sum, item) => sum + Number(item.plates), 0),
      availablePlates: posts
        .filter((post) => post.status === 'live')
        .reduce((sum, post) => sum + Number(post.plates_available), 0),
    };
  }, [data]);

  const handleHandover = async (reservation) => {
    setHandingId(reservation.id);
    try {
      const result = await api.handover(reservation.id);
      if (result.already_confirmed) {
        notify('That pickup was already confirmed. No extra points were added.', 'info');
      } else {
        notify(
          `Handed over ${platesLabel(reservation.plates)}. ${result.points_awarded} points added.`,
          'success'
        );
      }
      await load(true);
    } catch (err) {
      notify(err.message, 'error');
      load(true);
    } finally {
      setHandingId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="page page--narrow">
        <Loading label="Opening the hall dashboard..." />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="page page--narrow">
        <ErrorState message={error} onRetry={() => load(false)} title="Dashboard did not load" />
      </div>
    );
  }

  const hall = data.hall;
  const canPost = hall.status === 'approved';

  return (
    <div className="page">
      <PageHeader
        eyebrow="Hall dashboard"
        title={hall.name}
        subtitle={`${hall.address} · Pickup coordination refreshes every 5 seconds.`}
        actions={
          <div className="row-actions">
            <span className="live-pill">
              <span className="live-pill__dot" aria-hidden="true" />
              Live
            </span>
            {canPost ? (
              <button type="button" className="btn btn--primary btn--sm" onClick={() => navigate('hall-post')}>
                Post surplus food
              </button>
            ) : (
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => navigate('hall-post')}>
                Posting locked
              </button>
            )}
          </div>
        }
      />

      {hall.status !== 'approved' && (
        <div className={`notice ${hall.status === 'rejected' ? 'notice--danger' : 'notice--warning'}`}>
          <strong>
            {hall.status === 'pending' ? 'Hall pending admin approval' : 'Hall application rejected'}
          </strong>
          <p>
            {hall.status === 'pending'
              ? 'You can see the dashboard, but posting stays locked until an admin approves the hall.'
              : 'Posting is disabled. Contact the admin if you need the application reviewed again.'}
          </p>
        </div>
      )}

      {pollError && (
        <p className="inline-alert">Live refresh paused: {pollError}. Retrying automatically.</p>
      )}

      <div className="stat-grid">
        <Stat label="Points earned" value={hall.points} hint="one per collected plate" tone="amber" />
        <Stat label="Live posts" value={totals.livePosts} hint={`${totals.availablePlates} plates still available`} tone="green" />
        <Stat label="Active reservations" value={totals.activeReservations} hint={`${totals.reservedPlates} plates reserved`} />
        <Stat label="Status" value={statusLabel(hall.status)} hint={hall.phone} tone={hall.status === 'approved' ? 'green' : 'amber'} />
      </div>

      <section className="panel">
        <div className="panel__head">
          <div>
            <h2>Arriving now</h2>
            <p className="muted">
              Receivers with a live reservation. Hand over the food, then confirm it here. Points are
              awarded once.
            </p>
          </div>
          <Badge tone="warning">{totals.activeReservations} waiting</Badge>
        </div>

        {data.reservations.length === 0 ? (
          <div className="inline-empty">
            No one is on the way right now. New reservations appear here within five seconds.
          </div>
        ) : (
          <div className="arrival-list">
            {data.reservations.map((reservation) => (
              <div className="arrival" key={reservation.id}>
                <div className="arrival__avatar">{reservation.receiver_first_name.slice(0, 1)}</div>
                <div className="arrival__body">
                  <strong>{reservation.receiver_first_name}</strong>
                  <p>
                    {platesLabel(reservation.plates)} of {reservation.post_food_type}
                  </p>
                  <span className="muted">Reserved for pickup by {formatTime(reservation.expires_at)}</span>
                </div>
                <Timer
                  expiresAt={reservation.expires_at}
                  serverNow={data.server_now}
                  size="sm"
                  onExpire={() => load(true)}
                />
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => handleHandover(reservation)}
                  disabled={handingId === reservation.id}
                >
                  {handingId === reservation.id ? 'Confirming...' : 'Handed over'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel__head">
          <div>
            <h2>Your food posts</h2>
            <p className="muted">Open a post to see its end-of-post report and every reservation.</p>
          </div>
          {canPost && (
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => navigate('hall-post')}>
              Add another post
            </button>
          )}
        </div>

        {data.posts.length === 0 ? (
          <EmptyState
            title="No food posted yet"
            action={
              canPost ? (
                <button type="button" className="btn btn--primary btn--sm" onClick={() => navigate('hall-post')}>
                  Post surplus food
                </button>
              ) : undefined
            }
          >
            {canPost
              ? 'When the guests leave, post what is left. It only takes a minute and the food finds plates.'
              : 'Once the hall is approved you can publish surplus food here.'}
          </EmptyState>
        ) : (
          <div className="hall-post-grid">
            {data.posts.map((post) => {
              const photo = mediaUrl(post.photo);
              return (
                <article className="hall-post-card" key={post.id}>
                  <div className="hall-post-card__media">
                    {photo ? (
                      <img src={photo} alt={post.food_type} loading="lazy" />
                    ) : (
                      <div className="hall-post-card__fallback">{post.food_type.slice(0, 1)}</div>
                    )}
                    <Badge tone={statusTone(post.status)}>{statusLabel(post.status)}</Badge>
                  </div>
                  <div className="hall-post-card__body">
                    <h3>{post.food_type}</h3>
                    <p className="muted">
                      {post.plates_available} of {post.plates_total} plates left &middot; {post.pickup_window} min window
                    </p>
                    {post.status === 'live' && (
                      <Timer expiresAt={post.expires_at} serverNow={data.server_now} size="sm" />
                    )}
                    <div className="hall-post-card__stats">
                      <span>
                        <strong>{post.stats.reserved_plates}</strong> reserved
                      </span>
                      <span>
                        <strong>{post.stats.collected_plates}</strong> collected
                      </span>
                      <span>
                        <strong>{post.stats.points_earned}</strong> points
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn--secondary btn--block btn--sm"
                      onClick={() => navigate('hall-report', { id: post.id })}
                    >
                      View report
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
