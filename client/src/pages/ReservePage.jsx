import { useEffect, useState } from 'react';
import { api, mediaUrl } from '../api';
import { formatDateTime, formatTime, minutesSince, platesLabel } from '../format';
import PlateSelector from '../components/PlateSelector.jsx';
import Timer from '../components/Timer.jsx';
import { Badge, ErrorState, Loading } from '../components/Ui.jsx';

export default function ReservePage({
  me,
  navigate,
  requireLogin,
  notify,
  refreshMe,
  postId,
}) {
  const [post, setPost] = useState(null);
  const [serverNow, setServerNow] = useState(null);
  const [active, setActive] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [plates, setPlates] = useState(1);
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!postId) {
        setError('No food post was selected.');
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const data = await api.getPost(postId);
        if (cancelled) return;
        setPost(data.post);
        setServerNow(data.server_now);
        setImageFailed(false);
        setPlates((current) =>
          Math.min(Math.max(1, current), 25, Math.max(1, data.post.plates_available))
        );

        if (me?.role === 'receiver') {
          const activeData = await api.getActiveReservation();
          if (!cancelled) setActive(activeData.reservation);
        } else {
          setActive(null);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [postId, me?.role, me?.id, reloadKey]);

  const maxPlates = Math.min(25, Math.max(1, post?.plates_available || 1));

  const handleReserve = async () => {
    if (!me) {
      requireLogin('receiver');
      return;
    }
    if (me.role !== 'receiver') {
      notify('Only receiver accounts can reserve food. Switch accounts to continue.', 'error');
      return;
    }
    if (me.suspended) {
      notify('Your account is suspended after missed pickups. Ask an admin to reactivate it.', 'error');
      return;
    }
    setBusy(true);
    try {
      const data = await api.reserve(post.id, plates);
      notify(
        `Reserved ${platesLabel(data.reservation ? data.reservation.plates : plates)} at ${post.hall.name}. Collect within 20 minutes.`,
        'success'
      );
      await refreshMe();
      navigate('pickup');
    } catch (err) {
      notify(err.message, 'error');
      if (err.status === 409 || err.status === 400) setReloadKey((key) => key + 1);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="page page--narrow">
        <Loading label="Opening the food board..." />
      </div>
    );
  }

  if (error || !post) {
    return (
      <div className="page page--narrow">
        <ErrorState
          message={error || 'This post is no longer available.'}
          title="This plate has left the table"
          onRetry={() => setReloadKey((key) => key + 1)}
        />
        <div className="center">
          <button type="button" className="btn btn--primary" onClick={() => navigate('feed')}>
            Back to the feed
          </button>
        </div>
      </div>
    );
  }

  const photo = mediaUrl(post.photo);

  return (
    <div className="page">
      <button type="button" className="back-link" onClick={() => navigate('feed')}>
        &larr; Back to the feed
      </button>

      <div className="detail-layout">
        <article className="detail-main">
          <div className="detail-photo">
            {photo && !imageFailed ? (
              <img src={photo} alt={post.food_type} onError={() => setImageFailed(true)} />
            ) : (
              <div className="detail-photo__fallback">{post.food_type.slice(0, 1)}</div>
            )}
            <div className="detail-photo__overlay">
              <Badge tone="glass">{post.pickup_window} min pickup</Badge>
              <Timer expiresAt={post.expires_at} serverNow={serverNow} size="lg" />
            </div>
          </div>

          <div className="detail-body">
            <p className="detail-hall">
              <span className="dot" aria-hidden="true" />
              {post.hall.name}
            </p>
            <h1>{post.food_type}</h1>
            <p className="detail-address">{post.hall.address}</p>

            {post.notes && <p className="detail-notes">{post.notes}</p>}

            <div className="meta-grid">
              <div>
                <span>Cooked</span>
                <strong>{formatTime(post.cooked_at)}</strong>
                <small>about {minutesSince(post.cooked_at)} min ago</small>
              </div>
              <div>
                <span>Pickup by</span>
                <strong>{formatTime(post.expires_at)}</strong>
                <small>{formatDateTime(post.expires_at)}</small>
              </div>
              <div>
                <span>Plates left</span>
                <strong>{post.plates_available}</strong>
                <small>of {post.plates_total} posted</small>
              </div>
              <div>
                <span>Pickup window</span>
                <strong>{post.pickup_window} minutes</strong>
                <small>from posting time</small>
              </div>
            </div>

            <div className="detail-note">
              <strong>This is a pickup, not a delivery.</strong>
              <p>
                The hall gives the food to you in person, free of charge. Bring your own bags if you
                can. Once reserved, you have 20 minutes to collect or cancel so the plates return to
                the pool.
              </p>
            </div>
          </div>
        </article>

        <aside className="reserve-card">
          <span className="eyebrow">Reserve plates</span>
          <h2>How many can you carry?</h2>
          <p className="muted">
            {post.plates_available} {post.plates_available === 1 ? 'plate is' : 'plates are'} still
            available. One active reservation per phone.
          </p>

          {!me ? (
            <>
              <div className="notice notice--info">
                <strong>Sign in with your phone</strong>
                <p>Browse freely, but reserving needs a verified number so halls know who is coming.</p>
              </div>
              <button
                type="button"
                className="btn btn--primary btn--block"
                onClick={() => requireLogin('receiver')}
              >
                Sign in to reserve
              </button>
            </>
          ) : me.role !== 'receiver' ? (
            <>
              <div className="notice notice--warning">
                <strong>Receiver accounts only</strong>
                <p>You are signed in as a {me.role === 'hall' ? 'hall manager' : 'admin'}. Reservations are for hungry receivers.</p>
              </div>
              <button
                type="button"
                className="btn btn--primary btn--block"
                onClick={() => requireLogin('receiver')}
              >
                Switch to a receiver account
              </button>
            </>
          ) : me.suspended ? (
            <div className="notice notice--danger">
              <strong>Your account is suspended</strong>
              <p>
                You missed three pickups, so reserving is locked. Ask an admin to reactivate your
                account, which also resets your strikes.
              </p>
            </div>
          ) : active ? (
            <div className="notice notice--warning">
              <strong>You already have a reservation</strong>
              <p>
                {platesLabel(active.plates)} at {active.hall.name} is waiting. Finish or cancel that
                pickup before reserving again.
              </p>
              <div className="row-actions">
                <button type="button" className="btn btn--primary btn--sm" onClick={() => navigate('pickup')}>
                  Open my pickup
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('feed')}>
                  Keep browsing
                </button>
              </div>
            </div>
          ) : (
            <>
              <PlateSelector value={plates} onChange={setPlates} max={maxPlates} disabled={busy} />

              <ul className="check-list">
                <li>Collect within 20 minutes of reserving</li>
                <li>Hall phone and map appear on your pickup page</li>
                <li>Cancel before pickup if you cannot make it</li>
                <li>Three missed pickups suspend the account</li>
              </ul>

              <button
                type="button"
                className="btn btn--primary btn--block btn--lg"
                onClick={handleReserve}
                disabled={busy || post.plates_available < 1}
              >
                {busy ? 'Reserving...' : `Reserve ${platesLabel(plates)}`}
              </button>
              <p className="form-note">
                Reserving is free. If someone takes the last plate at the same moment, the database
                rolls back and you will be asked to refresh.
              </p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
