import { useCallback, useEffect, useState } from 'react';
import { api, mediaUrl } from '../api';
import { formatDateTime, formatTime, platesLabel } from '../format';
import Timer from '../components/Timer.jsx';
import { Badge, EmptyState, ErrorState, Loading, PageHeader } from '../components/Ui.jsx';

export default function PickupPage({ me, navigate, notify, refreshMe }) {
  const [reservation, setReservation] = useState(null);
  const [serverNow, setServerNow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [missed, setMissed] = useState(false);
  const [proof, setProof] = useState(null);
  const [preview, setPreview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const data = await api.getActiveReservation();
      setReservation(data.reservation);
      setServerNow(data.server_now);
      if (silent && !data.reservation) setMissed(true);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(false);
    const id = setInterval(() => load(true), 15000);
    return () => clearInterval(id);
  }, [load]);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );

  const handleFile = (event) => {
    const file = event.target.files && event.target.files[0];
    setProof(file || null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(file ? URL.createObjectURL(file) : '');
  };

  const handleCollect = async () => {
    if (!reservation) return;
    if (!proof) {
      notify('Attach a photo of the food as proof of collection.', 'error');
      return;
    }
    if (!/^image\/(jpeg|png)$/i.test(proof.type)) {
      notify('Proof must be a JPG or PNG image.', 'error');
      return;
    }
    if (proof.size > 5 * 1024 * 1024) {
      notify('Proof photo must be 5 MB or smaller.', 'error');
      return;
    }

    const form = new FormData();
    form.append('proof', proof);
    setSubmitting(true);
    try {
      const data = await api.collect(reservation.id, form);
      if (data.already_confirmed) {
        notify('This pickup was already confirmed.', 'info');
      } else {
        notify('Pickup confirmed. The hall earned points for every collected plate.', 'success');
      }
      await refreshMe();
      navigate('my-pickups');
    } catch (err) {
      notify(err.message, 'error');
      if (err.status === 409 || err.status === 404) load(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (!reservation) return;
    if (!confirmCancel) {
      setConfirmCancel(true);
      return;
    }
    setCancelling(true);
    try {
      await api.cancelReservation(reservation.id);
      notify('Reservation cancelled. The plates are back on the feed.', 'info');
      await refreshMe();
      navigate('feed');
    } catch (err) {
      notify(err.message, 'error');
      setConfirmCancel(false);
      load(true);
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="page page--narrow">
        <Loading label="Checking your reservation..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page page--narrow">
        <ErrorState message={error} onRetry={() => load(false)} title="Could not load your pickup" />
      </div>
    );
  }

  if (!reservation) {
    return (
      <div className="page page--narrow">
        <PageHeader
          eyebrow="Active pickup"
          title={missed ? 'Your pickup window closed' : 'No active pickup'}
          subtitle={
            missed
              ? 'The 20-minute window passed, so the reservation expired and a strike was added. The plates went back to the feed.'
              : 'Reserve a plate from the feed and its pickup details will appear here.'
          }
        />
        <EmptyState
          title={missed ? 'The food went back to the pool' : 'Nothing to collect right now'}
          action={
            <div className="row-actions">
              <button type="button" className="btn btn--primary" onClick={() => navigate('feed')}>
                Browse live food
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => navigate('my-pickups')}>
                My pickup history
              </button>
            </div>
          }
        >
          {me?.strikes > 0
            ? `You have ${me.strikes} of 3 strikes. Three missed pickups suspend the account.`
            : 'Reservations hold plates for 20 minutes only, so halls do not lose food that could feed someone else.'}
        </EmptyState>
      </div>
    );
  }

  const photo = mediaUrl(reservation.post.photo);
  const mapUrl = reservation.hall.lat && reservation.hall.lng
    ? `https://www.google.com/maps/search/?api=1&query=${reservation.hall.lat},${reservation.hall.lng}`
    : null;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Active pickup"
        title="Your plates are waiting"
        subtitle={`${platesLabel(reservation.plates)} reserved at ${reservation.hall.name}. Collect in person before the timer ends.`}
        actions={<Badge tone="success">Reserved</Badge>}
      />

      <div className="pickup-layout">
        <section className="pickup-card">
          <div className="pickup-card__top">
            <div className="pickup-card__food">
              {photo ? (
                <img src={photo} alt={reservation.post.food_type} />
              ) : (
                <div className="pickup-card__fallback">{reservation.post.food_type.slice(0, 1)}</div>
              )}
              <div>
                <h2>{reservation.post.food_type}</h2>
                <p className="muted">
                  {platesLabel(reservation.plates)} &middot; {reservation.hall.name}
                </p>
              </div>
            </div>
            <Timer
              expiresAt={reservation.expires_at}
              serverNow={serverNow}
              size="lg"
              onExpire={() => load(true)}
            />
          </div>

          <div className="pickup-deadline">
            <strong>Collect by {formatTime(reservation.expires_at)}</strong>
            <span>{formatDateTime(reservation.expires_at)}</span>
            <p>
              If you cannot make it, cancel before the timer ends. A missed pickup adds a strike; three
              strikes suspend the account.
            </p>
          </div>

          <div className="pickup-steps">
            <div>
              <span>1</span>
              <p>Walk to the hall address below. No delivery is available.</p>
            </div>
            <div>
              <span>2</span>
              <p>
                Tell the manager you are <strong>{me.first_name}</strong> and show reservation
                #{reservation.id}.
              </p>
            </div>
            <div>
              <span>3</span>
              <p>Take a photo of the food, upload it here, and confirm collection.</p>
            </div>
          </div>

          <div className="contact-panel">
            <div>
              <span className="contact-panel__label">Hall</span>
              <strong>{reservation.hall.name}</strong>
              <p>{reservation.hall.address}</p>
            </div>
            <div className="contact-panel__actions">
              <a className="btn btn--primary btn--sm" href={`tel:${reservation.hall.phone}`}>
                Call {reservation.hall.phone}
              </a>
              {mapUrl && (
                <a
                  className="btn btn--secondary btn--sm"
                  href={mapUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  Open map pin
                </a>
              )}
            </div>
          </div>
          <p className="form-note">
            The hall phone is shown only while this reservation is active. It disappears once you
            collect, cancel, or the timer expires.
          </p>
        </section>

        <aside className="proof-card">
          <span className="eyebrow">Proof of pickup</span>
          <h2>Confirm collection</h2>
          <p className="muted">
            A quick photo keeps the system honest. Only admins can see proof photos; other receivers
            never can.
          </p>

          <label className={`upload-drop ${preview ? 'has-preview' : ''}`}>
            <input type="file" accept="image/jpeg,image/png" onChange={handleFile} disabled={submitting} />
            {preview ? (
              <img src={preview} alt="Selected proof preview" />
            ) : (
              <span>
                <strong>Choose a photo</strong>
                <small>JPG or PNG, up to 5 MB</small>
              </span>
            )}
          </label>

          {preview && (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setProof(null);
                URL.revokeObjectURL(preview);
                setPreview('');
              }}
            >
              Remove photo
            </button>
          )}

          <button
            type="button"
            className="btn btn--primary btn--block"
            onClick={handleCollect}
            disabled={submitting || !proof}
          >
            {submitting ? 'Uploading proof...' : 'Upload proof & confirm'}
          </button>

          <div className="proof-card__divider" />

          {!confirmCancel ? (
            <button
              type="button"
              className="btn btn--ghost btn--block"
              onClick={handleCancel}
              disabled={cancelling}
            >
              I cannot collect, cancel
            </button>
          ) : (
            <div className="cancel-confirm">
              <p>Cancel this reservation and return the plates?</p>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn--danger btn--sm"
                  onClick={handleCancel}
                  disabled={cancelling}
                >
                  {cancelling ? 'Cancelling...' : 'Yes, cancel'}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setConfirmCancel(false)}
                  disabled={cancelling}
                >
                  Keep it
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
