import { api, api as apiClient, ApiError, API_BASE, mediaUrl } from './api.js';

export { api, ApiError, API_BASE, mediaUrl };

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

const KARACHI_TIME = new Intl.DateTimeFormat('en-PK', {
  timeZone: 'Asia/Karachi',
  dateStyle: 'medium',
  timeStyle: 'short',
});

const KARACHI_TIME_ONLY = new Intl.DateTimeFormat('en-PK', {
  timeZone: 'Asia/Karachi',
  hour: 'numeric',
  minute: '2-digit',
});

const KARACHI_DATE_ONLY = new Intl.DateTimeFormat('en-PK', {
  timeZone: 'Asia/Karachi',
  dateStyle: 'medium',
});

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return KARACHI_TIME.format(date);
}

export function formatTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return KARACHI_TIME_ONLY.format(date);
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return KARACHI_DATE_ONLY.format(date);
}

export function minutesSince(value) {
  if (!value) return 0;
  const ms = Date.now() - new Date(value).getTime();
  return Math.max(0, Math.floor(ms / 60000));
}

export function platesLabel(count) {
  const n = Number(count) || 0;
  return `${n} plate${n === 1 ? '' : 's'}`;
}

const STATUS_TEXT = {
  live: 'Live',
  reserved: 'Reserved',
  collected: 'Collected',
  expired: 'Missed',
  cancelled: 'Cancelled',
  closed: 'Closed',
  removed: 'Removed',
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
  suspended: 'Suspended',
  dismissed: 'Dismissed',
  actioned: 'Actioned',
};

export function statusLabel(status) {
  return STATUS_TEXT[status] || String(status || '').replaceAll('_', ' ');
}

export function statusTone(status) {
  if (['live', 'approved', 'collected'].includes(status)) return 'green';
  if (['reserved', 'pending'].includes(status)) return 'amber';
  if (['expired', 'rejected', 'suspended', 'removed'].includes(status)) return 'red';
  return 'slate';
}

export function initials(name) {
  const parts = String(name || '?')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return (parts[0]?.[0] || '?').toUpperCase() + (parts[1]?.[0] || '').toUpperCase();
}

export function roleLabel(role) {
  return role === 'receiver' ? 'Receiver' : role === 'hall' ? 'Wedding hall' : 'Admin';
}

export function userDisplayName(user) {
  if (!user) return 'Guest';
  if (user.role === 'hall') return user.name || 'Wedding hall';
  if (user.role === 'receiver') return user.first_name || 'Receiver';
  return user.username || 'Admin';
}

// datetime-local values must be displayed in Pakistan time, not the browser's
// local time. These two functions convert between the two representations.
const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;

export function toKarachiInputValue(date = new Date()) {
  return new Date(date.getTime() + PKT_OFFSET_MS).toISOString().slice(0, 16);
}

export function fromKarachiInputValue(value) {
  if (!value) return null;
  const date = new Date(`${value}:00+05:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function hallMapsUrl(lat, lng) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function showToast(message, tone = 'success') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const toast = document.createElement('div');
  toast.className = `toast toast--${tone}`;
  toast.textContent = message;
  root.appendChild(toast);
  window.setTimeout(() => {
    toast.classList.add('toast--out');
    window.setTimeout(() => toast.remove(), 250);
  }, 4200);
}

export function setBusy(button, busy, busyText) {
  if (!button) return;
  if (busy) {
    if (!button.dataset.originalText) button.dataset.originalText = button.textContent;
    button.disabled = true;
    button.classList.add('is-busy');
    button.textContent = busyText || 'Working...';
  } else {
    button.disabled = false;
    button.classList.remove('is-busy');
    if (button.dataset.originalText) {
      button.textContent = button.dataset.originalText;
      delete button.dataset.originalText;
    }
  }
}

export function setFormMessage(element, message, tone = 'info') {
  if (!element) return;
  element.textContent = message || '';
  element.className = `form-status${message ? ` form-status--${tone}` : ''}`;
}

function setStateHtml(target, tone, innerHtml) {
  target.classList.remove('hidden');
  // Page containers keep their `page` layout class; the centered state lives
  // inside. Small dedicated state boxes (feed, hall gate) become the state.
  if (target.id === 'app' || target.classList.contains('page')) {
    target.innerHTML = `<div class="state state--${tone}">${innerHtml}</div>`;
  } else {
    target.className = `state state--${tone}`;
    target.innerHTML = innerHtml;
  }
}

export function renderState(target, { title, message, actionHtml = '', tone = 'empty' }) {
  if (!target) return;
  setStateHtml(
    target,
    tone,
    `<div class="state-card">
       <h2>${escapeHtml(title)}</h2>
       <p>${escapeHtml(message)}</p>
       ${actionHtml}
     </div>`,
  );
}

export function renderLoading(target, message = 'Loading...') {
  if (!target) return;
  setStateHtml(target, 'loading', `<span class="spinner"></span><p>${escapeHtml(message)}</p>`);
}

export function renderError(target, error, retryLabel) {
  if (!target) return;
  const message = error instanceof Error ? error.message : String(error);
  setStateHtml(
    target,
    'error',
    `<div class="state-card">
       <h2>Something went wrong</h2>
       <p>${escapeHtml(message)}</p>
       ${
         retryLabel
           ? `<button class="btn btn--soft" type="button" id="retry-button">${escapeHtml(retryLabel)}</button>`
           : ''
       }
     </div>`,
  );
}

export function debounce(fn, wait = 200) {
  let timer = null;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}

export function roleHome(role) {
  if (role === 'hall') return '/hall-live.html';
  if (role === 'admin') return '/admin.html';
  return '/index.html';
}

// ---------------------------------------------------------------------------
// Header and footer
// ---------------------------------------------------------------------------

const NAV_ITEMS = {
  feed: { href: '/index.html', label: 'Food feed' },
  leaderboard: { href: '/leaderboard.html', label: 'Leaderboard' },
  'hall-register': { href: '/hall-register.html', label: 'Register a hall' },
  pickup: { href: '/pickup.html', label: 'My pickup' },
  'my-pickups': { href: '/my-pickups.html', label: 'My history' },
  'hall-live': { href: '/hall-live.html', label: 'Live dashboard' },
  'hall-post': { href: '/hall-post.html', label: 'Post food' },
  admin: { href: '/admin.html', label: 'Admin console' },
  abuse: { href: '/abuse.html', label: 'Abuse review' },
};

function navLink(item, active, className = '') {
  const current = active === item.key ? ' is-active' : '';
  return `<a class="nav-link${current}${className ? ` ${className}` : ''}" href="${item.href}"${active === item.key ? ' aria-current="page"' : ''}>${escapeHtml(item.label)}</a>`;
}

function navItem(key, active) {
  return navLink({ ...NAV_ITEMS[key], key }, active);
}

export function renderHeader(user, active = '') {
  const header = document.getElementById('site-header');
  if (!header) return;

  let links = navItem('feed', active) + navItem('leaderboard', active);

  if (!user) {
    links += navItem('hall-register', active);
  } else if (user.role === 'receiver') {
    links += navItem('pickup', active) + navItem('my-pickups', active);
  } else if (user.role === 'hall') {
    links += navItem('hall-live', active) + navItem('hall-post', active);
  } else if (user.role === 'admin') {
    links += navItem('admin', active) + navItem('abuse', active);
  }

  let account;
  if (user) {
    const name = userDisplayName(user);
    let sub = roleLabel(user.role);
    if (user.role === 'hall') sub = statusLabel(user.status);
    if (user.role === 'receiver' && user.suspended) sub = 'Suspended';

    account = `
      <div class="nav-account">
        <span class="avatar" aria-hidden="true">${escapeHtml(initials(name))}</span>
        <span class="nav-user">
          <strong>${escapeHtml(name)}</strong>
          <small>${escapeHtml(sub)}</small>
        </span>
        <button class="btn btn--ghost btn--small" type="button" data-logout>Log out</button>
      </div>
    `;
  } else {
    account = `
      <div class="nav-account">
        <button class="btn btn--primary btn--small" type="button" data-auth-open>Sign in</button>
      </div>
    `;
  }

  header.innerHTML = `
    <header class="site-header">
      <div class="nav container">
        <a class="brand" href="/index.html" aria-label="FoodZone home">
          <span class="brand-mark" aria-hidden="true">F</span>
          <span>Food<span class="brand-dot">Zone</span></span>
        </a>
        <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="nav-panel">
          <span></span><span></span><span></span>
          <span class="sr-only">Menu</span>
        </button>
        <div class="nav-panel" id="nav-panel">
          <nav class="nav-links" aria-label="Main navigation">${links}</nav>
          ${account}
        </div>
      </div>
    </header>
  `;
}

export function renderFooter() {
  const footer = document.getElementById('site-footer');
  if (!footer) return;
  footer.innerHTML = `
    <footer class="site-footer">
      <div class="container footer-inner">
        <p><strong>FoodZone</strong> rescues surplus wedding food in Lahore.</p>
        <nav class="footer-links" aria-label="Footer navigation">
          <a href="/index.html">Food feed</a>
          <a href="/leaderboard.html">Leaderboard</a>
          <a href="/hall-register.html">Register a hall</a>
        </nav>
      </div>
    </footer>
  `;
}

export async function initPage({ active = '', role = null } = {}) {
  renderFooter();

  let user = null;
  try {
    const data = await api.me();
    user = data.user;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) {
      showToast(error.message || 'Could not load your session', 'error');
    }
  }

  renderHeader(user, active);

  if (role) {
    const app = document.getElementById('app');
    if (!user) {
      renderState(app, {
        title: 'Sign in required',
        message: 'This page is private. Sign in to continue.',
        tone: 'empty',
        actionHtml: '<button class="btn btn--primary" type="button" data-auth-open>Sign in</button>',
      });
      return null;
    }
    if (user.role !== role) {
      renderState(app, {
        title: `This page is for ${roleLabel(role).toLowerCase()}s`,
        message: `You are signed in as ${roleLabel(user.role).toLowerCase()}. Use the page for your role instead.`,
        tone: 'empty',
        actionHtml: `
          <div class="state-actions">
            <a class="btn btn--primary" href="${roleHome(user.role)}">Go to my page</a>
            <button class="btn btn--ghost" type="button" data-logout>Switch account</button>
          </div>
        `,
      });
      return null;
    }
  }

  return user;
}

// ---------------------------------------------------------------------------
// Authentication modal
// ---------------------------------------------------------------------------

let lastFocused = null;

export function openAuthModal({ initialTab = 'receiver' } = {}) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  lastFocused = document.activeElement;

  root.innerHTML = `
    <div class="modal-backdrop" data-auth-backdrop>
      <section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <div class="modal-head">
          <div>
            <p class="eyebrow">Welcome to FoodZone</p>
            <h2 id="auth-title">Sign in</h2>
          </div>
          <button class="modal-close" type="button" aria-label="Close" data-auth-close>&times;</button>
        </div>
        <div class="modal-body">
          <div class="tabs" role="tablist" aria-label="Sign in as">
            <button class="tab" type="button" data-auth-tab="receiver">Receiver</button>
            <button class="tab" type="button" data-auth-tab="hall">Wedding hall</button>
            <button class="tab" type="button" data-auth-tab="admin">Admin</button>
          </div>

          <form class="form" id="auth-form" novalidate>
            <div class="field" data-auth-mode="phone">
              <label for="auth-phone">Mobile number</label>
              <div class="field-row field-row--tight">
                <input class="input" id="auth-phone" inputmode="tel" autocomplete="tel" placeholder="03001234567" />
                <button class="btn btn--ghost" type="button" id="auth-send-otp">Send OTP</button>
              </div>
              <p class="hint" id="auth-phone-hint">Use the phone registered with your account.</p>
            </div>

            <div class="field" data-auth-mode="phone">
              <label for="auth-otp">6-digit OTP</label>
              <input class="input" id="auth-otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="123456" />
            </div>

            <div class="field" data-auth-mode="phone" id="auth-name-field">
              <label for="auth-first-name">First name (new receivers only)</label>
              <input class="input" id="auth-first-name" maxlength="60" autocomplete="given-name" placeholder="Ayesha" />
            </div>

            <div class="field" data-auth-mode="admin">
              <label for="auth-username">Admin username</label>
              <input class="input" id="auth-username" autocomplete="username" placeholder="admin" />
            </div>

            <div class="field" data-auth-mode="admin">
              <label for="auth-password">Password</label>
              <input class="input" id="auth-password" type="password" autocomplete="current-password" placeholder="Your password" />
            </div>

            <div class="form-status" id="auth-message" role="status"></div>

            <button class="btn btn--primary btn--block" type="submit" id="auth-submit">Sign in</button>
            <p class="hint" id="auth-help">
              New receiver? Enter a phone number, request an OTP, and add your first name.
            </p>
          </form>
        </div>
      </section>
    </div>
  `;

  const backdrop = $('[data-auth-backdrop]', root);
  const form = $('#auth-form', root);
  const phone = $('#auth-phone', root);
  const otp = $('#auth-otp', root);
  const firstName = $('#auth-first-name', root);
  const username = $('#auth-username', root);
  const password = $('#auth-password', root);
  const sendButton = $('#auth-send-otp', root);
  const submitButton = $('#auth-submit', root);
  const message = $('#auth-message', root);
  const help = $('#auth-help', root);
  const nameField = $('#auth-name-field', root);
  const phoneHint = $('#auth-phone-hint', root);
  const title = $('#auth-title', root);

  let mode = ['receiver', 'hall', 'admin'].includes(initialTab) ? initialTab : 'receiver';

  const close = () => {
    root.innerHTML = '';
    document.removeEventListener('keydown', onKeyDown);
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') close();
  };

  function applyMode(nextMode) {
    mode = nextMode;
    $$('[data-auth-tab]', root).forEach((tab) => {
      const active = tab.dataset.authTab === mode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    $$('[data-auth-mode]', root).forEach((field) => {
      const visible = field.dataset.authMode === (mode === 'admin' ? 'admin' : 'phone');
      field.classList.toggle('hidden', !visible);
    });
    nameField.classList.toggle('hidden', mode !== 'receiver');
    setFormMessage(message, '');

    if (mode === 'admin') {
      title.textContent = 'Admin sign in';
      help.textContent = 'Admin accounts are created with the server script, never through this form.';
    } else if (mode === 'hall') {
      title.textContent = 'Hall sign in';
      help.textContent = 'Use the mobile number registered with your hall. New halls should register first.';
      phoneHint.textContent = 'This must be the phone number on the hall account.';
    } else {
      title.textContent = 'Receiver sign in';
      help.textContent = 'New receiver? Enter a phone number, request an OTP, and add your first name.';
      phoneHint.textContent = 'Use the phone registered with your account.';
    }

    const firstInput = mode === 'admin' ? username : phone;
    window.setTimeout(() => firstInput && firstInput.focus(), 30);
  }

  $$('[data-auth-tab]', root).forEach((tab) => {
    tab.addEventListener('click', () => applyMode(tab.dataset.authTab));
  });

  $('[data-auth-close]', root).addEventListener('click', close);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', onKeyDown);

  sendButton.addEventListener('click', async () => {
    const number = phone.value.trim();
    if (!number) {
      setFormMessage(message, 'Enter your mobile number first.', 'error');
      phone.focus();
      return;
    }
    setBusy(sendButton, true, 'Sending...');
    setFormMessage(message, '');
     try {
      const result = await api.sendOtp(number, 'login');
      const demoText = result.demo_code ? ` Demo OTP: ${result.demo_code}` : '';
      setFormMessage(
        message,
        `${result.message}${demoText} Enter the 6 digits below.`,
        'success',
      );
      otp.focus();
    } catch (error) {
      setFormMessage(message, error.message, 'error');
    } finally {
      setBusy(sendButton, false);
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setFormMessage(message, '');

    if (mode === 'admin') {
      if (!username.value.trim() || !password.value) {
        setFormMessage(message, 'Enter the admin username and password.', 'error');
        return;
      }
      setBusy(submitButton, true, 'Signing in...');
      try {
        await api.loginAdmin(username.value.trim(), password.value);
        setFormMessage(message, 'Signed in. Loading the admin console...', 'success');
        window.setTimeout(() => window.location.reload(), 350);
      } catch (error) {
        setFormMessage(message, error.message, 'error');
        setBusy(submitButton, false);
      }
      return;
    }

    if (!phone.value.trim() || !/^\d{6}$/.test(otp.value.trim())) {
      setFormMessage(message, 'Enter your phone number and the 6-digit OTP.', 'error');
      return;
    }

    setBusy(submitButton, true, 'Signing in...');
    try {
      await api.loginPhone(
        phone.value.trim(),
        otp.value.trim(),
        mode === 'receiver' ? firstName.value.trim() : '',
        mode,
      );
      setFormMessage(message, 'Signed in. Loading your page...', 'success');
      window.setTimeout(() => window.location.reload(), 350);
    } catch (error) {
      setFormMessage(message, error.message, 'error');
      setBusy(submitButton, false);
      otp.focus();
    }
  });

  applyMode(mode);
}

export function closeAuthModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

// ---------------------------------------------------------------------------
// Generic modal, used by "report a problem" on the receiver history page
// ---------------------------------------------------------------------------

export function openModal({ eyebrow = '', title, bodyHtml = '', footerHtml = '' }) {
  const root = document.getElementById('modal-root');
  if (!root) return null;
  lastFocused = document.activeElement;

  root.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop>
      <section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="generic-modal-title">
        <div class="modal-head">
          <div>
            ${eyebrow ? `<p class="eyebrow">${escapeHtml(eyebrow)}</p>` : ''}
            <h2 id="generic-modal-title">${escapeHtml(title)}</h2>
          </div>
          <button class="modal-close" type="button" aria-label="Close" data-modal-close>&times;</button>
        </div>
        <div class="modal-body">
          ${bodyHtml}
          ${footerHtml}
        </div>
      </section>
    </div>
  `;

  const backdrop = $('[data-modal-backdrop]', root);
  const close = () => {
    root.innerHTML = '';
    document.removeEventListener('keydown', onKeyDown);
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
  };
  const onKeyDown = (event) => {
    if (event.key === 'Escape') close();
  };

  $('[data-modal-close]', root).addEventListener('click', close);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', onKeyDown);

  return { root, close };
}

// ---------------------------------------------------------------------------
// Countdown timers
// ---------------------------------------------------------------------------

let liveCountdowns = [];

export function clearCountdowns() {
  liveCountdowns.forEach((id) => window.clearInterval(id));
  liveCountdowns = [];
}

export function startCountdown(element, expiresAt, serverNow, onExpire) {
  if (!element) return null;
  const offset = serverNow ? Date.now() - new Date(serverNow).getTime() : 0;
  let fired = false;
  let intervalId = null;

  const tick = () => {
    const remaining = new Date(expiresAt).getTime() - (Date.now() - offset);
    element.classList.remove('timer--urgent', 'timer--done');

    if (remaining <= 0) {
      element.textContent = 'Window closed';
      element.classList.add('timer--done');
      if (!fired) {
        fired = true;
        if (intervalId) window.clearInterval(intervalId);
        liveCountdowns = liveCountdowns.filter((id) => id !== intervalId);
        if (typeof onExpire === 'function') onExpire();
      }
      return;
    }

    const totalSeconds = Math.floor(remaining / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    element.textContent =
      hours > 0
        ? `${hours}h ${minutes}m left`
        : `${minutes}:${String(seconds).padStart(2, '0')} left`;

    if (remaining <= 5 * 60 * 1000) element.classList.add('timer--urgent');
  };

  tick();
  if (!fired) {
    intervalId = window.setInterval(tick, 1000);
    liveCountdowns.push(intervalId);
  }
  return intervalId;
}

export function startAllCountdowns(root = document, serverNow, onExpire) {
  clearCountdowns();
  $$('[data-countdown]', root).forEach((element) => {
    startCountdown(element, element.dataset.expires, serverNow, onExpire);
  });
}

// ---------------------------------------------------------------------------
// Global header events (registered once per page)
// ---------------------------------------------------------------------------

document.addEventListener('click', async (event) => {
  const authTrigger = event.target.closest('[data-auth-open]');
  if (authTrigger) {
    event.preventDefault();
    openAuthModal({ initialTab: authTrigger.dataset.authTab || 'receiver' });
    return;
  }

  const navToggle = event.target.closest('.nav-toggle');
  if (navToggle) {
    const header = navToggle.closest('.site-header');
    const open = header.classList.toggle('nav-open');
    navToggle.setAttribute('aria-expanded', String(open));
    return;
  }

  const navLink = event.target.closest('.nav-link');
  if (navLink) {
    const header = document.querySelector('.site-header');
    if (header) header.classList.remove('nav-open');
  }

  const logout = event.target.closest('[data-logout]');
  if (logout) {
    event.preventDefault();
    if (logout.dataset.busy === '1') return;
    logout.dataset.busy = '1';
    try {
      await apiClient.logout();
      window.location.href = '/index.html';
    } catch (error) {
      logout.dataset.busy = '';
      showToast(error.message, 'error');
    }
  }
});
