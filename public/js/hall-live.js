import {
  api,
  $,
  escapeHtml,
  formatDateTime,
  initPage,
  mediaUrl,
  platesLabel,
  renderError,
  renderLoading,
  showToast,
  startAllCountdowns,
  statusLabel,
  statusTone,
} from './common.js';
import { makeHot } from './hot-food.js';

const app = $('#app');
let loading = false;
let actionBusy = false;
let lastSignature = '';
let pollErrorShown = false;

function postRow(post) {
  const image = mediaUrl(post.photo);
  const stats = post.stats || {};
  return `
    <article class="post-row">
      <div class="post-row__media"${post.status === 'live' ? ' data-hot' : ''}>
        <img src="${escapeHtml(image)}" alt="${escapeHtml(post.food_type)}" decoding="async" />
      </div>
      <div>
        <div class="row-between">
          <h3>${escapeHtml(post.food_type)}</h3>
          <span class="badge badge--${statusTone(post.status)}">${escapeHtml(statusLabel(post.status))}</span>
        </div>
        <p>Posted ${escapeHtml(formatDateTime(post.created_at))} &middot; ${post.pickup_window} min window</p>
        <div class="post-row__stats">
          <span class="mini-stat">${post.plates_available} / ${post.plates_total} left</span>
          <span class="mini-stat">${stats.reserved_plates || 0} reserved</span>
          <span class="mini-stat">${stats.collected_plates || 0} collected</span>
          <span class="mini-stat">${stats.expired_plates || 0} missed</span>
          ${
            post.hall_photo
              ? `<a class="mini-stat" href="${escapeHtml(mediaUrl(post.hall_photo))}" target="_blank" rel="noopener">View hall photo</a>`
              : ''
          }
        </div>
      </div>
      <div class="post-row__actions">
        <a class="btn btn--ghost btn--small" href="/hall-report.html?id=${post.id}">Report</a>
        <button class="btn btn--danger btn--small" type="button" data-remove="${post.id}">Remove</button>
      </div>
    </article>
  `;
}

function queueItem(reservation) {
  return `
    <div class="queue-item">
      <strong>${escapeHtml(reservation.receiver_first_name)} &middot; ${escapeHtml(platesLabel(reservation.plates))}</strong>
      <p>${escapeHtml(reservation.post_food_type)} &middot; reserved ${escapeHtml(formatDateTime(reservation.created_at))}</p>
      <div class="queue-actions">
        <span class="timer" data-countdown data-expires="${escapeHtml(reservation.expires_at)}">Calculating...</span>
        <button class="btn btn--primary btn--small" type="button" data-handover="${reservation.id}" data-plates="${reservation.plates}">
          Handed over
        </button>
      </div>
    </div>
  `;
}

function render(data) {
  const { hall, posts, reservations, server_now: serverNow } = data;
  const livePosts = posts.filter((post) => post.status === 'live').length;
  const available = posts
    .filter((post) => post.status === 'live')
    .reduce((sum, post) => sum + Number(post.plates_available), 0);
  const reservedPlates = reservations.reduce((sum, row) => sum + Number(row.plates), 0);
  const collected = posts.reduce((sum, post) => sum + Number(post.stats.collected_plates || 0), 0);
  // Removed posts are hidden from the list but still counted in the totals.
  const sortedPosts = posts.filter((post) => post.status !== 'removed').sort((a, b) => {
    if (a.status === 'live' && b.status !== 'live') return -1;
    if (b.status === 'live' && a.status !== 'live') return 1;
    return new Date(b.created_at) - new Date(a.created_at);
  });

  app.innerHTML = `
    <header class="dashboard-head">
      <div>
        <p class="eyebrow">Hall dashboard</p>
        <h1>${escapeHtml(hall.name)}</h1>
        <p>${escapeHtml(hall.address)} &middot;
          <span class="badge badge--${statusTone(hall.status)}">${escapeHtml(statusLabel(hall.status))}</span>
        </p>
      </div>
      <div class="row-between">
        <a class="btn btn--primary" href="/hall-post.html">Post surplus food</a>
        <a class="btn btn--ghost" href="/leaderboard.html">Leaderboard</a>
      </div>
    </header>

    ${
      hall.status !== 'approved'
        ? `<div class="notice notice--warn">
             Your hall is <strong>${escapeHtml(statusLabel(hall.status).toLowerCase())}</strong>.
             You can see the dashboard, but posting food needs admin approval.
           </div>`
        : ''
    }

    <div class="stats">
      <div class="stat"><strong>${livePosts}</strong><span>Live posts</span></div>
      <div class="stat"><strong>${available}</strong><span>Plates available</span></div>
      <div class="stat"><strong>${reservedPlates}</strong><span>Plates reserved now</span></div>
      <div class="stat"><strong>${collected}</strong><span>Plates collected</span></div>
      <div class="stat"><strong>${hall.points}</strong><span>Hall points</span></div>
    </div>

    <div class="dashboard-grid mt-24">
      <section class="panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">Posts</p>
            <h2>Your food posts</h2>
          </div>
          <a class="btn btn--soft btn--small" href="/hall-post.html">New post</a>
        </div>
        <div class="panel-body">
          ${
            sortedPosts.length
              ? `<div class="stack-sm">${sortedPosts.map(postRow).join('')}</div>`
              : `<div class="state state--empty">
                   <div class="state-card">
                     <h2>No food posts yet</h2>
                     <p>When your wedding ends, post the surplus plates here. They appear in the public feed immediately.</p>
                     <a class="btn btn--primary" href="/hall-post.html">Post surplus food</a>
                   </div>
                 </div>`
          }
        </div>
      </section>

      <aside class="queue-card">
        <div class="row-between">
          <div>
            <p class="eyebrow">Live now</p>
            <h2>Pickup queue</h2>
          </div>
          <span class="badge badge--amber">${reservations.length} active</span>
        </div>
        <p class="hint">Mark a handover when the receiver collects. Points are awarded once per plate.</p>
        ${
          reservations.length
            ? `<div class="queue-list">${reservations.map(queueItem).join('')}</div>`
            : `<div class="state state--empty">
                 <div class="state-card">
                   <h2>No one waiting</h2>
                   <p>New receivers appear here automatically within 5 seconds.</p>
                 </div>
               </div>`
        }
      </aside>
    </div>
  `;

  startAllCountdowns(app, serverNow, () => load({ force: true }));
  app.querySelectorAll('[data-hot]').forEach(makeHot);

  app.querySelectorAll('[data-remove]').forEach((button) => {
    button.addEventListener('click', () => removePost(button));
  });

  document.querySelectorAll('[data-handover]').forEach((button) => {
    button.addEventListener('click', () => handover(button));
  });
}

async function handover(button) {
  if (actionBusy) return;
  const id = Number(button.dataset.handover);
  const plates = Number(button.dataset.plates);
  if (!window.confirm(`Mark ${platesLabel(plates)} as handed over? This awards ${plates} point${plates === 1 ? '' : 's'} to your hall.`)) {
    return;
  }

  actionBusy = true;
  button.disabled = true;
  button.textContent = 'Confirming...';
  try {
    const result = await api.handover(id);
    showToast(
      result.already_confirmed
        ? 'This handover was already confirmed.'
        : `Handed over. ${result.points_awarded} point${result.points_awarded === 1 ? '' : 's'} added.`,
      'success',
    );
    await load({ force: true });
  } catch (error) {
    showToast(error.message, 'error');
    if (error.status === 404 || error.status === 409) {
      await load({ force: true });
    }
  } finally {
    actionBusy = false;
  }
}

async function removePost(button) {
  if (actionBusy) return;
  if (!window.confirm('Remove this food post? Waiting reservations will be cancelled.')) return;

  actionBusy = true;
  button.disabled = true;
  button.textContent = 'Removing...';
  try {
    await api.removeHallPost(Number(button.dataset.remove));
    showToast('Food post removed.', 'success');
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    actionBusy = false;
    await load({ force: true });
  }
}

function signature(data) {
  return JSON.stringify({
    hall: [data.hall.id, data.hall.status, data.hall.points],
    posts: data.posts.map((post) => [
      post.id,
      post.status,
      post.plates_available,
      post.stats.reserved_plates,
      post.stats.collected_plates,
      post.stats.expired_plates,
      post.stats.cancelled_plates,
    ]),
    reservations: data.reservations.map((row) => [row.id, row.plates, row.expires_at]),
  });
}

async function load({ silent = false, force = false } = {}) {
  if (loading || (actionBusy && !force)) return;
  loading = true;
  if (!silent && !app.querySelector('.dashboard-head')) {
    renderLoading(app, 'Loading your hall dashboard...');
  }

  try {
    const data = await api.getHallPosts();
    const next = signature(data);
    if (force || next !== lastSignature) {
      lastSignature = next;
      render(data);
    }
    pollErrorShown = false;
  } catch (error) {
    if (!silent || !app.querySelector('.dashboard-head')) {
      renderError(app, error, 'Try again');
      const retry = $('#retry-button');
      if (retry) retry.addEventListener('click', () => load({ force: true }));
    } else if (!pollErrorShown) {
      pollErrorShown = true;
      showToast('Could not refresh the dashboard. Retrying...', 'error');
    }
  } finally {
    loading = false;
  }
}
(async () => {
  const user = await initPage({ active: 'hall-live', role: 'hall' });
  if (!user) return;
  load();
  window.setInterval(() => {
    if (!document.hidden) load({ silent: true });
  }, 5000);
})();