import { useEffect, useState } from 'react';

function LogoMark() {
  return (
    <span className="logo-mark" aria-hidden="true">
      <svg viewBox="0 0 40 40" role="img" focusable="false">
        <path
          d="M7 19h26c0 8.3-5.8 14-13 14S7 27.3 7 19Z"
          fill="currentColor"
          opacity="0.95"
        />
        <path d="M5 17h30" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <path
          d="M20 12c0-3.3 2.7-6 6-6 0 3.3-2.7 6-6 6Zm0 0c0-2.8-2.2-5-5-5 0 2.8 2.2 5 5 5Z"
          fill="#f5a524"
        />
      </svg>
    </span>
  );
}

function roleLabel(role) {
  if (role === 'receiver') return 'Receiver';
  if (role === 'hall') return 'Hall manager';
  if (role === 'admin') return 'Admin';
  return '';
}

export default function Navbar({ me, route, navigate, onLogin, onLogout }) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [route.name]);

  const links = [{ id: 'feed', label: 'Food feed' }];

  if (me?.role === 'receiver') {
    links.push({ id: 'pickup', label: 'Active pickup' });
    links.push({ id: 'my-pickups', label: 'My pickups' });
  }
  if (me?.role === 'hall') {
    links.push({ id: 'hall-live', label: 'Hall live' });
    links.push({ id: 'hall-post', label: 'Post food' });
  }
  if (me?.role === 'admin') {
    links.push({ id: 'admin', label: 'Admin' });
    links.push({ id: 'abuse', label: 'Abuse review' });
  }
  links.push({ id: 'leaderboard', label: 'Leaderboard' });

  const displayName =
    me?.role === 'receiver'
      ? me.first_name
      : me?.role === 'hall'
        ? me.name
        : me?.username || '';

  return (
    <header className="navbar-wrap">
      <nav className="navbar" aria-label="Main navigation">
        <button type="button" className="brand" onClick={() => navigate('feed')}>
          <LogoMark />
          <span className="brand__text">
            Food<span>Zone</span>
          </span>
        </button>

        <button
          type="button"
          className={`nav-toggle ${menuOpen ? 'is-open' : ''}`}
          aria-expanded={menuOpen}
          aria-label="Toggle menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span />
          <span />
          <span />
        </button>

        <div className={`nav-panel ${menuOpen ? 'is-open' : ''}`}>
          <div className="nav-links">
            {links.map((link) => (
              <button
                key={link.id}
                type="button"
                className={`nav-link ${route.name === link.id ? 'is-active' : ''}`}
                onClick={() => navigate(link.id)}
              >
                {link.label}
              </button>
            ))}
          </div>

          <div className="nav-account">
            {me ? (
              <>
                <div className="account-chip">
                  <span className={`account-chip__avatar account-chip__avatar--${me.role}`}>
                    {me.role === 'receiver'
                      ? (me.first_name || '?').slice(0, 1).toUpperCase()
                      : me.role === 'hall'
                        ? 'H'
                        : 'A'}
                  </span>
                  <span className="account-chip__text">
                    <strong>{displayName}</strong>
                    <small>
                      {roleLabel(me.role)}
                      {me.role === 'receiver' && me.suspended ? ' - suspended' : ''}
                      {me.role === 'hall' && me.status !== 'approved' ? ` - ${me.status}` : ''}
                    </small>
                  </span>
                </div>
                <button type="button" className="btn btn--ghost btn--sm" onClick={onLogout}>
                  Sign out
                </button>
              </>
            ) : (
              <button type="button" className="btn btn--primary btn--sm" onClick={() => onLogin('receiver')}>
                Sign in
              </button>
            )}
          </div>
        </div>
      </nav>
    </header>
  );
}
