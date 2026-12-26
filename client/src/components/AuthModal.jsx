import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

const TABS = [
  { id: 'receiver', label: 'Receiver' },
  { id: 'hall', label: 'Hall manager' },
  { id: 'admin', label: 'Admin' },
];

export default function AuthModal({
  open,
  initialTab = 'receiver',
  onClose,
  onAuthenticated,
  onGoRegister,
}) {
  const [tab, setTab] = useState(initialTab);
  const [phone, setPhone] = useState('');
  const [firstName, setFirstName] = useState('');
  const [otp, setOtp] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const otpRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setPhone('');
    setFirstName('');
    setOtp('');
    setUsername('');
    setPassword('');
    setSending(false);
    setSubmitting(false);
    setCodeSent(false);
    setNotice('');
    setError('');
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  const switchTab = (next) => {
    setTab(next);
    setError('');
    setNotice('');
    setCodeSent(false);
    setOtp('');
  };

  const sendCode = async () => {
    setError('');
    setNotice('');
    if (!phone.trim()) {
      setError('Enter your mobile number first.');
      return;
    }
    setSending(true);
    try {
      const data = await api.sendOtp(phone.trim(), 'login');
      setCodeSent(true);
      setNotice(data.message || 'OTP sent.');
      if (otpRef.current) otpRef.current.focus();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const submitPhone = async (event) => {
    event.preventDefault();
    setError('');
    if (!codeSent) {
      setError('Request an OTP first.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = { phone: phone.trim(), otp: otp.trim() };
      if (tab === 'receiver' && firstName.trim()) payload.first_name = firstName.trim();
      const data = await api.loginPhone(payload);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const submitAdmin = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await api.loginAdmin({ username: username.trim(), password });
      onAuthenticated(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
          &times;
        </button>

        <div className="auth-modal__intro">
          <span className="eyebrow">Welcome to FoodZone</span>
          <h2 id="auth-title">Save a plate. Share a meal.</h2>
          <p>Sign in with your phone and a one-time code. No password needed for receivers and halls.</p>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Account type">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`auth-tab ${tab === item.id ? 'is-active' : ''}`}
              onClick={() => switchTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {error && <p className="form-message form-message--error">{error}</p>}
        {notice && !error && <p className="form-message form-message--ok">{notice}</p>}

        {tab === 'admin' ? (
          <form className="stack" onSubmit={submitAdmin}>
            <label className="field">
              <span>Username</span>
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                placeholder="admin"
                required
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                placeholder="Your admin password"
                required
              />
            </label>
            <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
              {submitting ? 'Signing in...' : 'Sign in as admin'}
            </button>
            <p className="form-note">Admin accounts are created only with the server script.</p>
          </form>
        ) : (
          <form className="stack" onSubmit={submitPhone}>
            <label className="field">
              <span>Mobile number</span>
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                inputMode="tel"
                autoComplete="tel"
                placeholder="03001234567"
                required
              />
            </label>

            {tab === 'receiver' && (
              <label className="field">
                <span>
                  First name <small>required only for new receivers</small>
                </span>
                <input
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                  autoComplete="given-name"
                  placeholder="e.g. Ayesha"
                  maxLength={60}
                />
              </label>
            )}

            <div className="otp-row">
              <label className="field">
                <span>6-digit code</span>
                <input
                  ref={otpRef}
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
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
                {sending ? 'Sending...' : codeSent ? 'Send again' : 'Send code'}
              </button>
            </div>

            <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
              {submitting ? 'Signing in...' : `Sign in as ${tab === 'hall' ? 'hall manager' : 'receiver'}`}
            </button>

            {tab === 'hall' && (
              <button
                type="button"
                className="auth-register-link"
                onClick={() => {
                  onClose();
                  onGoRegister();
                }}
              >
                New hall? Register your marquee &rarr;
              </button>
            )}

            <p className="form-note">
              Development mode: the code is printed in the API terminal. It expires in 5 minutes and
              works once. Three sends per phone every 10 minutes.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
