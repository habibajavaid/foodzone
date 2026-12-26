import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { fromKarachiInputValue, toKarachiInputValue } from '../format';
import { Badge, ErrorState, Loading, PageHeader } from '../components/Ui.jsx';

const WINDOWS = [30, 45, 60];

export default function HallPostPage({ navigate, notify }) {
  const [hall, setHall] = useState(null);
  const [hallLoading, setHallLoading] = useState(true);
  const [hallError, setHallError] = useState('');
  const [form, setForm] = useState(() => ({
    food_type: '',
    plates_total: '',
    cooked_at: toKarachiInputValue(new Date()),
    pickup_window: '60',
    notes: '',
    fresh_confirmed: false,
  }));
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [limits] = useState(() => {
    const now = new Date();
    return {
      min: toKarachiInputValue(new Date(now.getTime() - 180 * 60 * 1000)),
      max: toKarachiInputValue(now),
    };
  });

  const loadHall = useCallback(async () => {
    setHallLoading(true);
    setHallError('');
    try {
      const data = await api.getHallMe();
      setHall(data.hall);
    } catch (err) {
      setHallError(err.message);
    } finally {
      setHallLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHall();
  }, [loadHall]);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );

  const update = (field) => (event) => {
    const value = field === 'fresh_confirmed' ? event.target.checked : event.target.value;
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleFile = (event) => {
    const file = event.target.files && event.target.files[0];
    setPhoto(file || null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(file ? URL.createObjectURL(file) : '');
  };

  const cookedInfo = useMemo(() => {
    if (!form.cooked_at) return null;
    const date = fromKarachiInputValue(form.cooked_at);
    if (Number.isNaN(date.getTime())) return null;
    const minutes = Math.round((Date.now() - date.getTime()) / 60000);
    return { minutes, tooOld: minutes > 180, future: minutes < 0 };
  }, [form.cooked_at]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    if (!photo) {
      setError('Add a photo of the food. Receivers need to see what they are collecting.');
      return;
    }
    if (!form.fresh_confirmed) {
      setError('Confirm that the food is fresh and safe to share.');
      return;
    }
    if (cookedInfo?.future) {
      setError('Cooked time cannot be in the future.');
      return;
    }
    if (cookedInfo?.tooOld) {
      setError('Food cooked more than 3 hours ago cannot be posted.');
      return;
    }

    const payload = new FormData();
    payload.append('food_type', form.food_type.trim());
    payload.append('plates_total', form.plates_total);
    payload.append('cooked_at', fromKarachiInputValue(form.cooked_at).toISOString());
    payload.append('pickup_window', form.pickup_window);
    payload.append('notes', form.notes.trim());
    payload.append('fresh_confirmed', 'true');
    payload.append('photo', photo);

    setSubmitting(true);
    try {
      await api.createHallPost(payload);
      notify('Food post published. Receivers can reserve it now.', 'success');
      navigate('hall-live');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (hallLoading) {
    return (
      <div className="page page--narrow">
        <Loading label="Checking your hall status..." />
      </div>
    );
  }

  if (hallError) {
    return (
      <div className="page page--narrow">
        <ErrorState message={hallError} onRetry={loadHall} title="Could not load your hall" />
      </div>
    );
  }

  if (hall.status !== 'approved') {
    return (
      <div className="page page--narrow">
        <PageHeader
          eyebrow="Hall dashboard"
          title="Posting is locked"
          subtitle={`${hall.name} is ${hall.status}. Only approved halls can publish surplus food.`}
        />
        <div className={`notice ${hall.status === 'rejected' ? 'notice--danger' : 'notice--warning'}`}>
          <strong>
            {hall.status === 'pending'
              ? 'Waiting for admin approval'
              : 'Your hall application was rejected'}
          </strong>
          <p>
            {hall.status === 'pending'
              ? 'An admin checks new halls before they can post. Keep this session open and refresh the dashboard for the status.'
              : 'Contact the admin with your hall details if you believe this was a mistake.'}
          </p>
        </div>
        <div className="center">
          <button type="button" className="btn btn--primary" onClick={() => navigate('hall-live')}>
            Back to the hall dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Post surplus"
        title="What is left over tonight?"
        subtitle="Fresh food only: cooked within the last 3 hours. The pickup timer starts the moment you publish."
        actions={<Badge tone="success">{hall.name}</Badge>}
      />

      <div className="form-layout">
        <form className="form-card" onSubmit={handleSubmit}>
          {error && <p className="form-message form-message--error">{error}</p>}

          <div className="field-grid">
            <label className="field">
              <span>Food type</span>
              <input
                value={form.food_type}
                onChange={update('food_type')}
                placeholder="Chicken biryani, seekh kebab..."
                minLength={2}
                maxLength={120}
                required
              />
            </label>
            <label className="field">
              <span>Plates available</span>
              <input
                type="number"
                min="1"
                max="500"
                step="1"
                value={form.plates_total}
                onChange={update('plates_total')}
                placeholder="40"
                required
              />
            </label>
          </div>

          <div className="field-grid">
            <label className="field">
              <span>Cooked at (PKT)</span>
              <input
                type="datetime-local"
                value={form.cooked_at}
                onChange={update('cooked_at')}
                min={limits.min}
                max={limits.max}
                required
              />
              {cookedInfo && (
                <small className={cookedInfo.tooOld || cookedInfo.future ? 'field__warning' : 'muted'}>
                  {cookedInfo.future
                    ? 'This time is in the future.'
                    : cookedInfo.tooOld
                      ? `Cooked ${cookedInfo.minutes} minutes ago - over the 3 hour limit.`
                      : `Cooked about ${cookedInfo.minutes} minutes ago.`}
                </small>
              )}
            </label>
            <label className="field">
              <span>Pickup window</span>
              <select value={form.pickup_window} onChange={update('pickup_window')} required>
                {WINDOWS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes} minutes
                  </option>
                ))}
              </select>
              <small className="muted">The post closes automatically when this window ends.</small>
            </label>
          </div>

          <label className="field">
            <span>
              Notes <small>optional</small>
            </span>
            <textarea
              value={form.notes}
              onChange={update('notes')}
              rows={3}
              maxLength={500}
              placeholder="Biryani with raita, bring your own container. Gate 2 on the service road."
            />
          </label>

          <label className={`upload-drop ${preview ? 'has-preview' : ''}`}>
            <input type="file" accept="image/jpeg,image/png" onChange={handleFile} disabled={submitting} />
            {preview ? (
              <img src={preview} alt="Selected food preview" />
            ) : (
              <span>
                <strong>Add a food photo (required)</strong>
                <small>JPG or PNG, up to 5 MB. The image is content-checked on the server.</small>
              </span>
            )}
          </label>

          <label className="check-row">
            <input
              type="checkbox"
              checked={form.fresh_confirmed}
              onChange={update('fresh_confirmed')}
              required
            />
            <span>
              I confirm this food is fresh, safe, and was cooked less than 3 hours ago. I understand
              that food safety is my responsibility.
            </span>
          </label>

          <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={submitting}>
            {submitting ? 'Publishing...' : 'Publish food post'}
          </button>
        </form>

        <aside className="side-card">
          <span className="eyebrow">Freshness rules</span>
          <ul className="check-list">
            <li>Cooking time must be within the last 3 hours. The database trigger rejects anything older, even if the API is bypassed.</li>
            <li>Pickup windows are 30, 45, or 60 minutes. After that the post closes and leftover plates are recorded.</li>
            <li>Plates are held for each reservation for 20 minutes, then returned automatically with a strike.</li>
            <li>Mark a reservation handed over to earn one point per plate on the leaderboard.</li>
          </ul>
          <div className="notice notice--info">
            <strong>Photo tips</strong>
            <p>Show the actual trays, good light, no old photos. Receivers report mismatches to the admins.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
