import {
  api,
  $,
  escapeHtml,
  formatDateTime,
  formatTime,
  hallMapsUrl,
  initPage,
  mediaUrl,
  openAuthModal,
  platesLabel,
  renderError,
  renderLoading,
  renderState,
  setBusy,
  showToast,
  startAllCountdowns,
} from './common.js';
 
const app = $('#app');
const params = new URLSearchParams(window.location.search);
const postId = Number(params.get('id'));
 
let user = null;
let post = null;
let activeReservation = null;
let serverNow = null;
let plates = 1;
// Set when the person comes from the assistant, e.g. ?id=4&plates=3
const wantedPlates = Number(params.get('plates')) || 0;
 
function maxPlates() {
  return Math.min(25, Number(post?.plates_available || 0));
}
 
function setPlates(next) {
  const max = maxPlates();
  plates = Math.max(1, Math.min(max, Number(next) || 1));
  const count = $('#plate-count');
  if (count) count.textContent = platesLabel(plates);
  const reserveButton = $('#reserve-button');
  if (reserveButton) reserveButton.textContent = `Confirm Reserve ${platesLabel(plates)}`;
  document.querySelectorAll('[data-plate]').forEach((chip) => {
    chip.classList.toggle('is-active', Number(chip.dataset.plate) === plates);
  });
}
 
// The 3D scene leans a little towards the mouse or finger.
function tiltStage(stage) {
  stage.addEventListener('pointermove', (event) => {
    const box = stage.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    stage.style.setProperty('--rx', `${(-y * 8).toFixed(1)}deg`);
    stage.style.setProperty('--ry', `${(x * 8).toFixed(1)}deg`);
  });
  stage.addEventListener('pointerleave', () => {
    stage.style.setProperty('--rx', '0deg');
    stage.style.setProperty('--ry', '0deg');
  });
}
 
// Shown only to the hall that made the post, and to the admin. The server checks this again.
async function removePost(button) {
  if (!window.confirm('Remove this food post? Waiting reservations will be cancelled.')) return;
  setBusy(button, true, 'Removing...');
  try {
    if (user.role === 'admin') await api.removePost(post.id);
    else await api.removeHallPost(post.id);
    showToast('Food post removed.', 'success');
    window.setTimeout(() => {
      window.location.href = user.role === 'admin' ? '/admin.html' : '/hall-live.html';
    }, 900);
  } catch (error) {
    showToast(error.message, 'error');
    setBusy(button, false);
  }
}
 
function renderPost() {
  const image = mediaUrl(post.photo);
  const distance =
    post.distance_km === null || post.distance_km === undefined
      ? 'Live in Lahore'
      : `${Number(post.distance_km).toFixed(1)} km away`;
  const max = maxPlates();
  const canReserve = max > 0;
 
  app.innerHTML = `
    <p class="mb-0"><a href="/index.html">&larr; Back to the food feed</a></p>
 
    <div class="detail-grid mt-24">
      <div class="detail-media food-stage">
        <div class="stage-scene">
          ${
            post.hall_photo
              ? `<img class="stage-hall" src="${escapeHtml(mediaUrl(post.hall_photo))}" alt="Inside ${escapeHtml(post.hall.name)}" />`
              : ''
          }
          <div class="stage-dish">
            <div class="stage-rim">
              <img class="stage-food" src="${escapeHtml(image)}" alt="${escapeHtml(post.food_type)}" />
            </div>
          </div>
          <i class="stage-steam"></i><i class="stage-steam"></i><i class="stage-steam"></i>
        </div>
      </div>
      <div class="detail-body">
        <div class="detail-head">
          <div>
            <span class="badge badge--green">Live</span>
            <h1 class="mt-0">${escapeHtml(post.food_type)}</h1>
            <p>${escapeHtml(post.hall.name)} &middot; ${escapeHtml(post.hall.address)}</p>
          </div>
        </div>
 
 
        ${
          user && (user.role === 'admin' || (user.role === 'hall' && user.id === post.hall.id))
            ? `<p><button class="btn btn--danger btn--small" type="button" id="remove-post">Remove this post</button></p>`
            : ''
        }
 
        <div class="meta-list">
          <div class="meta"><span>Plates available</span><strong>${post.plates_available}</strong></div>
          <div class="meta"><span>Pickup window</span><strong>${post.pickup_window} minutes</strong></div>
          <div class="meta"><span>Cooked</span><strong>${escapeHtml(formatDateTime(post.cooked_at))}</strong></div>
          <div class="meta"><span>Must collect by</span><strong>${escapeHtml(formatDateTime(post.expires_at))}</strong></div>
        </div>
 
        <p class="timer" data-countdown data-expires="${escapeHtml(post.expires_at)}">Calculating...</p>
 
        <p class="muted">${escapeHtml(post.notes || 'No extra notes from the hall.')}</p>
 
        <a class="btn btn--ghost btn--small" href="${escapeHtml(hallMapsUrl(post.hall.lat, post.hall.lng))}" target="_blank" rel="noreferrer">
          Open hall location in Maps
        </a>
 
        <div class="stack mt-24">
          ${
            !user
              ? `<div class="notice notice--info">
                   Sign in as a receiver to reserve these plates.
                   <button class="btn btn--primary btn--small" type="button" id="sign-in-to-reserve">Sign in</button>
                 </div>`
              : ''
          }
 
          ${
            user && user.role !== 'receiver'
              ? `<div class="notice notice--warn">
                   You are signed in as a ${escapeHtml(user.role)}. Only receiver accounts can reserve plates.
                 </div>`
              : ''
          }
 
          ${
            user?.role === 'receiver' && user.suspended
              ? `<div class="notice notice--error">
                   Your receiver account is suspended. Contact an admin before reserving more food.
                 </div>`
              : ''
          }
 
          ${
            activeReservation
              ? `<div class="notice notice--warn">
                   You already have an active reservation for
                   <strong>${escapeHtml(activeReservation.post.food_type)}</strong>.
                   <a href="/pickup.html">Open my pickup</a>.
                 </div>`
              : canReserve
                ? `<div>
                     <div class="row-between">
                       <div>
                         <h2 class="mb-0">How many plates?</h2>
                         <p class="hint">One active reservation at a time. You can reserve 1 to 25 plates.</p>
                       </div>
                     </div>
                     <div class="plate-picker">
                       <button class="plate-step" type="button" id="plate-minus" aria-label="Fewer plates">&minus;</button>
                       <strong class="plate-count" id="plate-count">${escapeHtml(platesLabel(plates))}</strong>
                       <button class="plate-step" type="button" id="plate-plus" aria-label="More plates">+</button>
                     </div>
                     <div class="quick-plates">
                       ${[1, 2, 4, 6, 10]
                         .filter((n) => n <= max)
                         .map(
                           (n) =>
                             `<button class="chip${n === plates ? ' is-active' : ''}" type="button" data-plate="${n}">${n}</button>`,
                         )
                         .join('')}
                     </div>
                     <button class="btn btn--primary btn--block" type="button" id="reserve-button">
                       Confirm Reserve ${escapeHtml(platesLabel(plates))}
                     </button>
                     <p class="hint">The hall holds the plates for 20 minutes. If you do not collect in time, the reservation expires and may add a strike.</p>
                   </div>`
                : `<div class="notice notice--error">No plates are left on this post. <a href="/index.html">Browse other food</a>.</div>`
          }
        </div>
 
        <p class="hint">Pickup is free. The hall phone number appears after you reserve.</p>
        <p class="hint">${escapeHtml(distance)}</p>
      </div>
    </div>
  `;
 
  tiltStage($('.food-stage'));
  const removeButton = $('#remove-post');
  if (removeButton) removeButton.addEventListener('click', () => removePost(removeButton));
 
  startAllCountdowns(app, serverNow, () => {
    showToast('This pickup window has closed.', 'error');
    window.setTimeout(() => window.location.reload(), 900);
  });
 
  if (!activeReservation && canReserve) {
    setPlates(Math.min(wantedPlates || 4, max));
    $('#plate-minus').addEventListener('click', () => setPlates(plates - 1));
    $('#plate-plus').addEventListener('click', () => setPlates(plates + 1));
    document.querySelectorAll('[data-plate]').forEach((chip) => {
      chip.addEventListener('click', () => setPlates(Number(chip.dataset.plate)));
    });
    $('#reserve-button').addEventListener('click', reserve);
  }
 
  const signIn = $('#sign-in-to-reserve');
  if (signIn) signIn.addEventListener('click', () => openAuthModal({ initialTab: 'receiver' }));
}
 
async function reserve() {
  if (!user) {
    openAuthModal({ initialTab: 'receiver' });
    return;
  }
  if (user.role !== 'receiver') {
    showToast('Only receiver accounts can reserve plates.', 'error');
    return;
  }
  if (user.suspended) {
    showToast('Your account is suspended. Contact an admin.', 'error');
    return;
  }
 
  const button = $('#reserve-button');
  setBusy(button, true, 'Reserving...');
  try {
    const { reservation } = await api.reserve(post.id, plates);
    showToast(
      `Reserved. Collect from ${reservation.hall.name}, ${reservation.hall.address} before ${formatTime(reservation.expires_at)}.`,
      'success',
    );
    window.setTimeout(() => {
      window.location.href = '/pickup.html';
    }, 2500);
  } catch (error) {
    setBusy(button, false);
    showToast(error.message, 'error');
    if (error.status === 401) {
      openAuthModal({ initialTab: 'receiver' });
    } else if (error.status === 409) {
      if (/active reservation/i.test(error.message)) {
        window.setTimeout(() => {
          window.location.href = '/pickup.html';
        }, 1200);
      } else {
        window.setTimeout(() => window.location.reload(), 1200);
      }
    }
  }
}
 
async function load() {
  if (!postId || Number.isNaN(postId)) {
    renderState(app, {
      title: 'Food post not found',
      message: 'The link is missing a post id.',
      actionHtml: '<a class="btn btn--primary" href="/index.html">Back to the feed</a>',
    });
    return;
  }
 
  renderLoading(app, 'Loading this food post...');
  try {
    const [postData, activeData] = await Promise.all([
      api.getPost(postId),
      user?.role === 'receiver'
        ? api.getActiveReservation().catch(() => ({ reservation: null }))
        : Promise.resolve({ reservation: null }),
    ]);
    post = postData.post;
    serverNow = postData.server_now;
    activeReservation = activeData.reservation;
    if (activeReservation) {
      plates = Number(activeReservation.plates);
    }
    renderPost();
  } catch (error) {
    if (error.status === 404) {
      renderState(app, {
        title: 'This post is no longer available',
        message: 'It may have expired, run out of plates, or been removed.',
        actionHtml: '<a class="btn btn--primary" href="/index.html">Browse live food</a>',
      });
      return;
    }
    renderError(app, error, 'Try again');
    const retry = $('#retry-button');
    if (retry) retry.addEventListener('click', load);
  }
}
 
(async () => {
  user = await initPage({ active: 'feed' });
  load();
})();