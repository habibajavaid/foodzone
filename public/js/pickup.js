import {
  api,
  $,
  escapeHtml,
  formatDateTime,
  hallMapsUrl,
  initPage,
  mediaUrl,
  platesLabel,
  renderError,
  renderLoading,
  setBusy,
  setFormMessage,
  showToast,
  startAllCountdowns,
} from './common.js';

const app = $('#app');
let user = null;
let reservation = null;
let serverNow = null;
let loading = false;
let currentReservationId = null;

function emptyView() {
  app.innerHTML = `
    <header class="page-head">
      <p class="eyebrow">Receiver</p>
      <h1>My pickup</h1>
      <p>Your 20-minute reservation, pickup steps, and proof photo live here.</p>
    </header>
    ${
      user && user.suspended
        ? `<div class="notice notice--error">
             Your account is suspended after repeated missed pickups. Contact an admin to reactivate it.
           </div>`
        : ''
    }
    <div class="state state--empty">
      <div class="state-card">
        <h2>No active pickup</h2>
        <p>Reserve food from the live feed and it will appear here with the hall phone number and timer.</p>
        <div class="state-actions">
          <a class="btn btn--primary" href="/index.html">Browse live food</a>
          <a class="btn btn--ghost" href="/my-pickups.html">View my history</a>
        </div>
      </div>
    </div>
  `;
}

function renderReservation() {
  const image = mediaUrl(reservation.post.photo);
  const phone = String(reservation.hall.phone || '');
  const phoneHref = phone ? `tel:${phone.replace(/[^\d+]/g, '')}` : '#';
  const maps = hallMapsUrl(reservation.hall.lat, reservation.hall.lng);

  app.innerHTML = `
    <header class="page-head">
      <p class="eyebrow">Receiver</p>
      <h1>Your pickup is waiting</h1>
      <p>Collect within 20 minutes of reserving. The hall phone number stays private and is shown only to you while this reservation is active.</p>
    </header>

    <article class="reservation-card">
      <div class="reservation-top">
        <img src="${escapeHtml(image)}" alt="${escapeHtml(reservation.post.food_type)}" decoding="async" />
        <div class="reservation-info">
          <div class="row-between">
            <span class="badge badge--amber">Reserved</span>
            <span class="timer" data-countdown data-expires="${escapeHtml(reservation.expires_at)}">Calculating...</span>
          </div>
          <h1>${escapeHtml(reservation.post.food_type)}</h1>
          <p class="muted">${escapeHtml(reservation.hall.name)} &middot; ${escapeHtml(reservation.hall.address)}</p>
          <div class="meta-list">
            <div class="meta"><span>Plates</span><strong>${escapeHtml(platesLabel(reservation.plates))}</strong></div>
            <div class="meta"><span>Reserved at</span><strong>${escapeHtml(formatDateTime(reservation.created_at))}</strong></div>
            <div class="meta"><span>Collect by</span><strong>${escapeHtml(formatDateTime(reservation.expires_at))}</strong></div>
            <div class="meta"><span>Hall phone</span><strong>${escapeHtml(phone || 'Unavailable')}</strong></div>
          </div>
        </div>
      </div>

      <div class="pickup-body">
        <div class="pickup-grid">
          <div>
            <h2>Pickup steps</h2>
            <ol class="pickup-steps">
              <li class="step">
                <strong>Go to the hall now</strong>
                <small>Use the map button below. Ask for the FoodZone surplus counter or the manager.</small>
              </li>
              <li class="step">
                <strong>Show this reservation</strong>
                <small>Give your first name and the number of plates: ${escapeHtml(platesLabel(reservation.plates))}.</small>
              </li>
              <li class="step">
                <strong>Take a proof photo</strong>
                <small>The photo is seen by admins only. It is not shown in the public feed or to the hall.</small>
              </li>
              <li class="step">
                <strong>Confirm collection</strong>
                <small>Upload the photo and press the button. The hall earns ${reservation.plates} point${reservation.plates === 1 ? '' : 's'}.</small>
              </li>
            </ol>

            <div class="row-between mt-24">
              <a class="btn btn--soft" href="${escapeHtml(maps)}" target="_blank" rel="noreferrer">Open in Maps</a>
              ${
                phone
                  ? `<a class="btn btn--ghost" href="${escapeHtml(phoneHref)}">Call ${escapeHtml(phone)}</a>`
                  : '<span class="hint">The hall phone is not available.</span>'
              }
            </div>
          </div>

          <form class="proof-form" id="proof-form" novalidate>
            <h3>Confirm collection</h3>
            <p class="hint">JPG or PNG, up to 4 MB. Take the photo at the hall when you receive the food.</p>

            <div class="field">
              <label for="proof">Proof photo</label>
              <input class="input" id="proof" name="proof" type="file" accept="image/jpeg,image/png" />
              <img id="proof-preview" class="proof-preview hidden" alt="Selected proof preview" />
            </div>

            <div class="form-status" id="pickup-message" role="status"></div>

            <div class="form-actions">
              <button class="btn btn--primary btn--block" type="submit" id="collect-button">I collected the food</button>
              <button class="btn btn--ghost btn--block" type="button" id="cancel-button">Cancel reservation</button>
            </div>
            <p class="hint">Cancelling returns the plates to the feed. It does not add a strike.</p>
          </form>
        </div>
      </div>
    </article>

    <p class="hint"><a href="/my-pickups.html">View my pickup history</a></p>
  `;

  startAllCountdowns(app, serverNow, () => {
    showToast('Your pickup window expired. The reservation was released.', 'error');
    window.setTimeout(() => window.location.reload(), 1000);
  });

  const proof = $('#proof');
  const preview = $('#proof-preview');
  proof.addEventListener('change', () => {
    if (preview.dataset.url) URL.revokeObjectURL(preview.dataset.url);
    const file = proof.files && proof.files[0];
    if (!file) {
      preview.classList.add('hidden');
      preview.removeAttribute('src');
      return;
    }
    const url = URL.createObjectURL(file);
    preview.dataset.url = url;
    preview.src = url;
    preview.classList.remove('hidden');
    setFormMessage($('#pickup-message'), '');
  });

  $('#proof-form').addEventListener('submit', collect);
  $('#cancel-button').addEventListener('click', cancel);
}

async function collect(event) {
  event.preventDefault();
  const input = $('#proof');
  const file = input.files && input.files[0];
  const message = $('#pickup-message');

  if (!file) {
    setFormMessage(message, 'Upload a proof photo before confirming collection.', 'error');
    input.focus();
    return;
  }

  const formData = new FormData();
  formData.append('proof', file);

  const button = $('#collect-button');
  setBusy(button, true, 'Confirming...');
  setFormMessage(message, '');
  try {
    const result = await api.collectReservation(reservation.id, formData);
    const text = result.already_confirmed
      ? 'This collection was already confirmed.'
      : `Collected. ${result.points_awarded} point${result.points_awarded === 1 ? '' : 's'} awarded to the hall.`;
    showToast(text, 'success');
    window.setTimeout(() => {
      window.location.href = '/my-pickups.html';
    }, 550);
  } catch (error) {
    setBusy(button, false);
    setFormMessage(message, error.message, 'error');
    if (error.status === 409 || error.status === 404) {
      window.setTimeout(() => window.location.reload(), 1200);
    }
  }
}

async function cancel() {
  if (!window.confirm('Cancel this reservation and return the plates to the feed?')) return;
  const button = $('#cancel-button');
  setBusy(button, true, 'Cancelling...');
  try {
    await api.cancelReservation(reservation.id);
    showToast('Reservation cancelled. The plates are back in the feed.', 'success');
    window.setTimeout(() => {
      window.location.href = '/index.html';
    }, 500);
  } catch (error) {
    setBusy(button, false);
    showToast(error.message, 'error');
    if (error.status === 409) {
      window.setTimeout(() => window.location.reload(), 1000);
    }
  }
}

async function load({ silent = false } = {}) {
  if (loading) return;
  loading = true;
  if (!silent) renderLoading(app, 'Checking your active reservation...');

  try {
    const data = await api.getActiveReservation();
    reservation = data.reservation;
    serverNow = data.server_now;

    if (!reservation) {
      currentReservationId = null;
      emptyView();
      return;
    }

    if (reservation.id === currentReservationId) {
      // Same reservation: keep the form (and any chosen file) intact.
      return;
    }

    currentReservationId = reservation.id;
    renderReservation();
  } catch (error) {
    if (error.status === 401) {
      window.location.reload();
      return;
    }
    renderError(app, error, 'Try again');
    const retry = $('#retry-button');
    if (retry) retry.addEventListener('click', () => load());
  } finally {
    loading = false;
  }
}

(async () => {
  user = await initPage({ active: 'pickup', role: 'receiver' });
  if (!user) return;
  load();
  window.setInterval(() => {
    if (!document.hidden) load({ silent: true });
  }, 15000);
})();
