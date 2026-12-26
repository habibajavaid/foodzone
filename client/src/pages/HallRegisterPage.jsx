import { useState } from 'react';
import { api } from '../api';
import { Badge, PageHeader } from '../components/Ui.jsx';

const EMPTY_FORM = {
  name: '',
  address: '',
  phone: '',
  lat: '',
  lng: '',
  otp: '',
};

export default function HallRegisterPage({ me, navigate, notify, refreshMe }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [otpSent, setOtpSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };

  const sendCode = async () => {
    setError('');
    setNotice('');
    if (!form.phone.trim()) {
      setError('Enter the hall mobile number first.');
      return;
    }
    setSending(true);
    try {
      const data = await api.sendOtp(form.phone.trim(), 'hall_register');
      setOtpSent(true);
      setNotice(data.message || 'OTP sent.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const useMyLocation = () => {
    setError('');
    if (!navigator.geolocation) {
      setError('This browser cannot read your location. Type the coordinates manually.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setForm((current) => ({
          ...current,
          lat: position.coords.latitude.toFixed(6),
          lng: position.coords.longitude.toFixed(6),
        }));
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setError(
          err.code === 1
            ? 'Location permission was denied. Enter the hall coordinates manually.'
            : 'Could not read your location. Enter the coordinates manually.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');

    const lat = Number(form.lat);
    const lng = Number(form.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setError('Latitude and longitude must be numbers. Use the location button if you can.');
      return;
    }
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setError('Latitude must be -90 to 90 and longitude -180 to 180.');
      return;
    }

    setSubmitting(true);
    try {
      await api.registerHall({
        name: form.name.trim(),
        address: form.address.trim(),
        phone: form.phone.trim(),
        lat,
        lng,
        otp: form.otp.trim(),
      });
      await refreshMe();
      notify('Hall submitted. An admin will review the application.', 'success');
      navigate('hall-live');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Hall registration"
        title="Give surplus food a second life"
        subtitle="Register your marquee with the phone that will post food. An admin approves every hall before it can publish."
      />

      {me && (
        <p className="inline-alert">
          You are currently signed in as a {me.role === 'hall' ? 'hall manager' : me.role}. Registering
          a hall replaces this session.
        </p>
      )}

      <div className="form-layout">
        <form className="form-card" onSubmit={handleSubmit}>
          <div className="form-card__head">
            <h2>Hall details</h2>
            <Badge tone="warning">Approval required</Badge>
          </div>

          {error && <p className="form-message form-message--error">{error}</p>}
          {notice && !error && <p className="form-message form-message--ok">{notice}</p>}

          <div className="field-grid">
            <label className="field">
              <span>Hall name</span>
              <input
                value={form.name}
                onChange={update('name')}
                placeholder="Royal Palm Marquee"
                minLength={2}
                maxLength={120}
                required
              />
            </label>
            <label className="field">
              <span>Mobile number</span>
              <input
                value={form.phone}
                onChange={update('phone')}
                inputMode="tel"
                placeholder="03001234567"
                required
              />
            </label>
          </div>

          <label className="field">
            <span>Full address</span>
            <input
              value={form.address}
              onChange={update('address')}
              placeholder="Main Canal Road, opposite Harbanspura, Lahore"
              minLength={5}
              maxLength={255}
              required
            />
          </label>

          <div className="field-grid field-grid--coords">
            <label className="field">
              <span>Latitude</span>
              <input
                value={form.lat}
                onChange={update('lat')}
                inputMode="decimal"
                placeholder="31.520400"
                required
              />
            </label>
            <label className="field">
              <span>Longitude</span>
              <input
                value={form.lng}
                onChange={update('lng')}
                inputMode="decimal"
                placeholder="74.358700"
                required
              />
            </label>
            <button
              type="button"
              className="btn btn--secondary btn--sm field-grid__button"
              onClick={useMyLocation}
              disabled={locating}
            >
              {locating ? 'Locating...' : 'Use my location'}
            </button>
          </div>

          <p className="form-note">
            Coordinates place your hall in the 3 km feed. On desktop browsers geolocation works on
            localhost or HTTPS; otherwise enter the pin from Google Maps.
          </p>

          <fieldset className="otp-fieldset">
            <legend>Verify the phone</legend>
            <div className="otp-row">
              <label className="field">
                <span>6-digit OTP</span>
                <input
                  value={form.otp}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      otp: event.target.value.replace(/\D/g, '').slice(0, 6),
                    }))
                  }
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="------"
                  required
                />
              </label>
              <button
                type="button"
                className="btn btn--secondary otp-row__button"
                onClick={sendCode}
                disabled={sending}
              >
                {sending ? 'Sending...' : otpSent ? 'Send new code' : 'Send code'}
              </button>
            </div>
            <p className="form-note">
              In development the code is printed in the API terminal. It expires in 5 minutes, works
              once, and only three sends are allowed per phone every 10 minutes.
            </p>
          </fieldset>

          <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={submitting}>
            {submitting ? 'Submitting hall...' : 'Submit for approval'}
          </button>
        </form>

        <aside className="side-card">
          <span className="eyebrow">What happens next</span>
          <ol className="step-list">
            <li>
              <strong>Admin review</strong>
              <p>We check your hall name, address, and phone. You cannot post until approved.</p>
            </li>
            <li>
              <strong>Post surplus</strong>
              <p>
                Food must be cooked within the last 3 hours. Choose a 30, 45, or 60 minute pickup
                window and add a photo.
              </p>
            </li>
            <li>
              <strong>Hand it over</strong>
              <p>See live reservations, then mark each one handed over. One point per collected plate.</p>
            </li>
            <li>
              <strong>Climb the leaderboard</strong>
              <p>Approved halls are ranked publicly by plates rescued.</p>
            </li>
          </ol>
        </aside>
      </div>
    </div>
  );
}
