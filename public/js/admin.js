import {
  api,
  $,
  escapeHtml,
  formatDateTime,
  hallMapsUrl,
  initPage,
  renderError,
  renderLoading,
  showToast,
} from './common.js';

const app = $('#app');
let pendingHalls = [];
let suspendedReceivers = [];
let livePosts = [];
let actionBusy = false;

function pendingHallRow(hall) {
  return `
    <div class="list-row">
      <div class="list-main">
        <h3>${escapeHtml(hall.name)}</h3>
        <p>${escapeHtml(hall.address)}</p>
        <p>${escapeHtml(hall.phone)} &middot; registered ${escapeHtml(formatDateTime(hall.created_at))}</p>
        <p><a href="${escapeHtml(hallMapsUrl(hall.lat, hall.lng))}" target="_blank" rel="noreferrer">Open location in Maps</a></p>
      </div>
      <div class="list-side">
        <button class="btn btn--primary btn--small" type="button" data-approve="${hall.id}">Approve</button>
        <button class="btn btn--danger btn--small" type="button" data-reject="${hall.id}">Reject</button>
      </div>
    </div>
  `;
}

function suspendedRow(receiver) {
  return `
    <div class="list-row">
      <div class="list-main">
        <h3>${escapeHtml(receiver.first_name)}</h3>
        <p>${escapeHtml(receiver.phone)} &middot; ${receiver.strikes}/3 strikes &middot; ${receiver.open_flags} open flag${receiver.open_flags === 1 ? '' : 's'}</p>
        <p>Account created ${escapeHtml(formatDateTime(receiver.created_at))}</p>
      </div>
      <div class="list-side">
        <button class="btn btn--soft btn--small" type="button" data-reactivate="${receiver.id}" data-name="${escapeHtml(receiver.first_name)}">Reactivate</button>
      </div>
    </div>
  `;
}

function livePostRow(post) {
  return `
    <div class="list-row">
      <div class="list-main">
        <h3>${escapeHtml(post.food_type)}</h3>
        <p>${escapeHtml(post.hall.name)} &middot; ${Number(post.plates_available)} plates left</p>
      </div>
      <div class="list-side">
        <button class="btn btn--danger btn--small" type="button" data-remove="${post.id}">Remove</button>
      </div>
    </div>
  `;
}

function render() {
  app.innerHTML = `
    <header class="dashboard-head">
      <div>
        <p class="eyebrow">Admin</p>
        <h1>Moderation console</h1>
        <p>Approve wedding halls, reactivate suspended receivers, and review abuse reports. Admins cannot post or reserve food.</p>
      </div>
      <div class="row-between">
        <a class="btn btn--primary" href="/abuse.html">Abuse review</a>
        <a class="btn btn--ghost" href="/leaderboard.html">Leaderboard</a>
      </div>
    </header>

    <div class="stats">
      <div class="stat"><strong>${pendingHalls.length}</strong><span>Halls waiting</span></div>
      <div class="stat"><strong>${suspendedReceivers.length}</strong><span>Suspended receivers</span></div>
      <div class="stat"><strong>Masked</strong><span>Phone privacy</span></div>
    </div>

    <div class="two-col mt-24">
      <section class="panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">Hall approvals</p>
            <h2>Waiting for review</h2>
          </div>
          <span class="badge badge--amber">${pendingHalls.length} pending</span>
        </div>
        <div class="panel-body">
          ${
            pendingHalls.length
              ? `<div class="list">${pendingHalls.map(pendingHallRow).join('')}</div>`
              : `<div class="state state--empty">
                   <div class="state-card">
                     <h2>No halls waiting</h2>
                     <p>New hall registrations appear here for approval.</p>
                   </div>
                 </div>`
          }
        </div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">Receivers</p>
            <h2>Suspended accounts</h2>
          </div>
          <span class="badge badge--red">${suspendedReceivers.length} suspended</span>
        </div>
        <div class="panel-body">
          ${
            suspendedReceivers.length
              ? `<div class="list">${suspendedReceivers.map(suspendedRow).join('')}</div>`
              : `<div class="state state--empty">
                   <div class="state-card">
                     <h2>No suspended receivers</h2>
                     <p>Receivers are suspended automatically after three missed pickups.</p>
                   </div>
                 </div>`
          }
        </div>
      </section>
    </div>

    <section class="panel mt-24">
      <div class="panel-head">
        <div>
          <p class="eyebrow">Food posts</p>
          <h2>Live posts</h2>
        </div>
        <span class="badge badge--green">${livePosts.length} live</span>
      </div>
      <div class="panel-body">
        ${
          livePosts.length
            ? `<div class="list">${livePosts.map(livePostRow).join('')}</div>`
            : '<p>No live food posts.</p>'
        }
      </div>
    </section>

    <div class="notice notice--info mt-24">
      Phone numbers are masked in the admin API. Reactivating a receiver resets their strikes to zero and closes open receiver flags.
    </div>
  `;

  document.querySelectorAll('[data-remove]').forEach((button) => {
    button.addEventListener('click', () => removePost(Number(button.dataset.remove), button));
  });
  document.querySelectorAll('[data-approve]').forEach((button) => {
    button.addEventListener('click', () => decideHall(Number(button.dataset.approve), 'approve', button));
  });
  document.querySelectorAll('[data-reject]').forEach((button) => {
    button.addEventListener('click', () => decideHall(Number(button.dataset.reject), 'reject', button));
  });
  document.querySelectorAll('[data-reactivate]').forEach((button) => {
    button.addEventListener('click', () =>
      reactivate(Number(button.dataset.reactivate), button.dataset.name, button),
    );
  });
}

async function removePost(id, button) {
  if (actionBusy) return;
  if (!window.confirm('Remove this food post? Waiting reservations will be cancelled.')) return;

  actionBusy = true;
  button.disabled = true;
  button.textContent = 'Removing...';
  try {
    await api.removePost(id);
    showToast('Food post removed.', 'success');
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    actionBusy = false;
    await load({ silent: true });
  }
}

async function decideHall(id, decision, button) {
  if (actionBusy) return;
  if (
    decision === 'reject' &&
    !window.confirm('Reject this hall? It will not be able to post food.')
  ) {
    return;
  }

  actionBusy = true;
  button.disabled = true;
  button.textContent = decision === 'approve' ? 'Approving...' : 'Rejecting...';
  try {
    if (decision === 'approve') {
      await api.approveHall(id);
      showToast('Hall approved. It can now post food.', 'success');
    } else {
      await api.rejectHall(id);
      showToast('Hall rejected.', 'success');
    }
    await load({ silent: true });
  } catch (error) {
    showToast(error.message, 'error');
    if (error.status === 409) await load({ silent: true });
  } finally {
    actionBusy = false;
  }
}

async function reactivate(id, name, button) {
  if (actionBusy) return;
  if (
    !window.confirm(
      `Reactivate ${name}? This resets strikes to zero and closes their open receiver flags.`,
    )
  ) {
    return;
  }

  actionBusy = true;
  button.disabled = true;
  button.textContent = 'Reactivating...';
  try {
    await api.reactivateReceiver(id);
    showToast(`${name} reactivated.`, 'success');
    await load({ silent: true });
  } catch (error) {
    showToast(error.message, 'error');
    if (error.status === 409) await load({ silent: true });
  } finally {
    actionBusy = false;
  }
}

async function load({ silent = false } = {}) {
  if (!silent && !app.querySelector('.dashboard-head')) {
    renderLoading(app, 'Loading the admin console...');
  }
  try {
    const [pending, suspended, feed] = await Promise.all([
      api.getPendingHalls(),
      api.getSuspended(),
      api.getPosts(),
    ]);
    livePosts = feed.posts || [];
    pendingHalls = pending.halls || [];
    suspendedReceivers = suspended.receivers || [];
    render();
  } catch (error) {
    if (error.status === 401) {
      window.location.reload();
      return;
    }
    renderError(app, error, 'Try again');
    const retry = $('#retry-button');
    if (retry) retry.addEventListener('click', () => load());
  }
}

(async () => {
  const user = await initPage({ active: 'admin', role: 'admin' });
  if (!user) return;
  load();
})();