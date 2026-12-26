import {
  api,
  $,
  $$,
  escapeHtml,
  formatDateTime,
  initPage,
  mediaUrl,
  openModal,
  platesLabel,
  renderError,
  renderLoading,
  setBusy,
  setFormMessage,
  showToast,
  statusLabel,
  statusTone,
} from './common.js';

const app = $('#app');
let data = null;
let filter = 'all';

const FILTERS = [
  ['all', 'All'],
  ['reserved', 'Active'],
  ['collected', 'Collected'],
  ['expired', 'Missed'],
  ['cancelled', 'Cancelled'],
];

function filteredPickups() {
  if (!data) return [];
  if (filter === 'all') return data.pickups;
  return data.pickups.filter((pickup) => pickup.status === filter);
}

function pickupRow(pickup) {
  const image = mediaUrl(pickup.post.photo);
  const canReport = ['reserved', 'collected'].includes(pickup.status);
  const isActive = pickup.status === 'reserved';

  return `
    <article class="list-row">
      <div class="list-row__media">
        <img src="${escapeHtml(image)}" alt="${escapeHtml(pickup.post.food_type)}" decoding="async" />
      </div>
      <div class="list-main">
        <div class="row-between">
          <h3>${escapeHtml(pickup.post.food_type)}</h3>
          <span class="badge badge--${statusTone(pickup.status)}">${escapeHtml(statusLabel(pickup.status))}</span>
        </div>
        <p>${escapeHtml(pickup.hall.name)} &middot; ${escapeHtml(pickup.hall.address)}</p>
        <p>${escapeHtml(platesLabel(pickup.plates))} &middot; ${escapeHtml(formatDateTime(pickup.created_at))}</p>
      </div>
      <div class="list-side">
        ${
          isActive
            ? '<a class="btn btn--primary btn--small" href="/pickup.html">Open pickup</a>'
            : ''
        }
        ${
          canReport
            ? `<button class="btn btn--ghost btn--small" type="button" data-report="${pickup.post.id}" data-food="${escapeHtml(pickup.post.food_type)}">Report problem</button>`
            : ''
        }
      </div>
    </article>
  `;
}

function render() {
  const user = data.user;
  const pickups = filteredPickups();
  const collected = data.pickups
    .filter((pickup) => pickup.status === 'collected')
    .reduce((sum, pickup) => sum + Number(pickup.plates), 0);
  const active = data.pickups.filter((pickup) => pickup.status === 'reserved').length;
  const missed = data.pickups.filter((pickup) => pickup.status === 'expired').length;
  const strikes = Number(user.strikes || 0);

  app.innerHTML = `
    <header class="page-head">
      <p class="eyebrow">Receiver</p>
      <h1>My pickups</h1>
      <p>Every reservation you have made, including active pickups, collected plates, misses, and cancellations.</p>
    </header>

    ${
      user.suspended
        ? `<div class="notice notice--error">
             <strong>Account suspended.</strong> You have ${strikes} missed pickups. An admin must reactivate your account before you can reserve again.
           </div>`
        : strikes > 0
          ? `<div class="notice notice--warn">
               <strong>${strikes} missed pickup${strikes === 1 ? '' : 's'}.</strong>
               Three missed pickups suspend an account. Collect before the timer runs out.
             </div>`
          : ''
    }

    <div class="stats">
      <div class="stat"><strong>${collected}</strong><span>Plates collected</span></div>
      <div class="stat"><strong>${active}</strong><span>Active now</span></div>
      <div class="stat"><strong>${missed}</strong><span>Missed pickups</span></div>
      <div class="stat">
        <strong>${strikes}/3</strong>
        <span>Strikes</span>
        <span class="strike-dots" aria-label="${strikes} of 3 strikes">
          ${[1, 2, 3].map((n) => `<span class="strike-dot${n <= strikes ? ' is-filled' : ''}"></span>`).join('')}
        </span>
      </div>
    </div>

    <section class="panel mt-24">
      <div class="panel-head">
        <div>
          <p class="eyebrow">History</p>
          <h2>Your reservations</h2>
        </div>
        <label class="search">
          <span class="sr-only">Filter reservations</span>
          <select class="select" id="filter-select">
            ${FILTERS.map(
              ([value, label]) =>
                `<option value="${value}"${filter === value ? ' selected' : ''}>${label}</option>`,
            ).join('')}
          </select>
        </label>
      </div>
      <div class="panel-body">
        <div class="filter-row">
          ${FILTERS.map(
            ([value, label]) =>
              `<button class="tab${filter === value ? ' is-active' : ''}" type="button" data-filter="${value}">${label}</button>`,
          ).join('')}
        </div>
        ${
          pickups.length
            ? `<div class="list">${pickups.map(pickupRow).join('')}</div>`
            : `<div class="state state--empty">
                 <div class="state-card">
                   <h2>No ${filter === 'all' ? '' : escapeHtml(filter)} pickups</h2>
                   <p>${filter === 'all' ? 'Reserve food from the live feed and it will appear here.' : 'Try another filter.'}</p>
                   <a class="btn btn--primary" href="/index.html">Browse live food</a>
                 </div>
               </div>`
        }
      </div>
    </section>
  `;

  $$('[data-filter]', app).forEach((button) => {
    button.addEventListener('click', () => {
      filter = button.dataset.filter;
      render();
    });
  });

  const select = $('#filter-select');
  if (select) {
    select.addEventListener('change', () => {
      filter = select.value;
      render();
    });
  }

  $$('[data-report]', app).forEach((button) => {
    button.addEventListener('click', () =>
      openReport(Number(button.dataset.report), button.dataset.food),
    );
  });
}

function openReport(postId, foodType) {
  const modal = openModal({
    eyebrow: 'Receiver report',
    title: `Report ${foodType}`,
    bodyHtml: `
      <p class="hint">This goes to the admin only. Describe what went wrong at pickup or with the food.</p>
      <form class="form" id="flag-form" novalidate>
        <div class="field">
          <label for="flag-reason">What happened?</label>
          <textarea class="textarea" id="flag-reason" rows="4" maxlength="500" placeholder="The food did not match the photo or was cold..." required></textarea>
          <p class="hint">At least 3 characters, up to 500.</p>
        </div>
        <div class="form-status" id="flag-message" role="status"></div>
        <button class="btn btn--primary" type="submit" id="flag-submit">Send report</button>
      </form>
    `,
  });
  if (!modal) return;

  const form = $('#flag-form', modal.root);
  const reason = $('#flag-reason', modal.root);
  const message = $('#flag-message', modal.root);
  const submit = $('#flag-submit', modal.root);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = reason.value.trim();
    if (text.length < 3) {
      setFormMessage(message, 'Please describe the problem.', 'error');
      return;
    }
    setBusy(submit, true, 'Sending...');
    try {
      await api.flagPost(postId, text);
      modal.close();
      showToast('Report sent to the admin.', 'success');
    } catch (error) {
      setFormMessage(message, error.message, 'error');
      setBusy(submit, false);
    }
  });

  reason.focus();
}

async function load() {
  renderLoading(app, 'Loading your pickup history...');
  try {
    data = await api.getMyPickups();
    render();
  } catch (error) {
    renderError(app, error, 'Try again');
    const retry = $('#retry-button');
    if (retry) retry.addEventListener('click', load);
  }
}

(async () => {
  const user = await initPage({ active: 'my-pickups', role: 'receiver' });
  if (!user) return;
  load();
})();
