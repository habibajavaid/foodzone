import {
  api,
  $,
  escapeHtml,
  formatDateTime,
  initPage,
  mediaUrl,
  renderError,
  renderLoading,
  showToast,
  statusLabel,
  statusTone,
} from './common.js';

const app = $('#app');
let flags = [];
let filter = 'all';
let actionBusy = false;

function flagCard(flag) {
  const isPost = flag.kind === 'post';
  const proof = flag.proof_photo ? mediaUrl(flag.proof_photo) : null;

  return `
    <article class="queue-item">
      <div class="row-between">
        <span class="badge badge--${isPost ? 'amber' : 'red'}">${isPost ? 'Post report' : 'Receiver flag'}</span>
        <span class="hint">${escapeHtml(formatDateTime(flag.created_at))}</span>
      </div>

      <h3 class="mt-0">${
        isPost
          ? escapeHtml(flag.post?.food_type || 'Removed post')
          : escapeHtml(flag.receiver?.first_name || 'Receiver')
      }</h3>

      <p>${escapeHtml(flag.reason)}</p>

      ${
        isPost
          ? `<p class="hint">
               ${escapeHtml(flag.post?.hall_name || 'Unknown hall')} &middot;
               post status: ${escapeHtml(statusLabel(flag.post?.status || 'removed'))}
               ${flag.flagged_by_first_name ? ` &middot; reported by ${escapeHtml(flag.flagged_by_first_name)}` : ''}
             </p>
             ${
               proof
                 ? `<div class="stack-sm">
                      <span class="hint">Latest proof photo from the reporter (admin only)</span>
                      <img class="review-proof" src="${escapeHtml(proof)}" alt="Proof photo for the flagged post" loading="lazy" />
                    </div>`
                 : '<p class="hint">No proof photo was found for this report.</p>'
             }`
          : `<p class="hint">
               ${escapeHtml(flag.receiver?.phone || 'Masked phone')} &middot;
               ${flag.receiver?.suspended ? 'Suspended' : 'Active'}
             </p>`
      }

      <div class="queue-actions mt-24">
        <button class="btn btn--ghost btn--small" type="button" data-dismiss="${flag.id}">Dismiss flag</button>
        ${
          isPost && flag.post_id
            ? `<button class="btn btn--danger btn--small" type="button" data-remove-post="${flag.post_id}">Remove post</button>`
            : ''
        }
        ${
          !isPost && flag.receiver_id
            ? `<button class="btn btn--primary btn--small" type="button" data-reactivate="${flag.receiver_id}" data-name="${escapeHtml(flag.receiver?.first_name || 'receiver')}">Reactivate receiver</button>`
            : ''
        }
      </div>
    </article>
  `;
}

function render() {
  const visible = filter === 'all' ? flags : flags.filter((flag) => flag.kind === filter);
  const postFlags = flags.filter((flag) => flag.kind === 'post').length;
  const receiverFlags = flags.filter((flag) => flag.kind === 'receiver').length;

  app.innerHTML = `
    <header class="dashboard-head">
      <div>
        <p class="eyebrow">Admin</p>
        <h1>Abuse review</h1>
        <p>Open reports only. Dismiss a flag once reviewed, remove unsafe posts, or reactivate a suspended receiver.</p>
      </div>
      <div class="row-between">
        <a class="btn btn--primary" href="/admin.html">Admin console</a>
        <a class="btn btn--ghost" href="/index.html">Food feed</a>
      </div>
    </header>

    <div class="stats">
      <div class="stat"><strong>${flags.length}</strong><span>Open flags</span></div>
      <div class="stat"><strong>${postFlags}</strong><span>Post reports</span></div>
      <div class="stat"><strong>${receiverFlags}</strong><span>Receiver flags</span></div>
    </div>

    <div class="filter-row mt-24">
      <button class="tab${filter === 'all' ? ' is-active' : ''}" type="button" data-filter="all">All (${flags.length})</button>
      <button class="tab${filter === 'post' ? ' is-active' : ''}" type="button" data-filter="post">Post reports (${postFlags})</button>
      <button class="tab${filter === 'receiver' ? ' is-active' : ''}" type="button" data-filter="receiver">Receiver flags (${receiverFlags})</button>
    </div>

    ${
      visible.length
        ? `<div class="list">${visible.map(flagCard).join('')}</div>`
        : `<div class="state state--empty">
             <div class="state-card">
               <h2>Nothing open</h2>
               <p>${flags.length ? 'No flags match this filter.' : 'There are no open abuse reports right now.'}</p>
               <a class="btn btn--primary" href="/admin.html">Back to admin console</a>
             </div>
           </div>`
    }
  `;

  document.querySelectorAll('[data-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      filter = button.dataset.filter;
      render();
    });
  });
  document.querySelectorAll('[data-dismiss]').forEach((button) => {
    button.addEventListener('click', () => dismiss(Number(button.dataset.dismiss), button));
  });
  document.querySelectorAll('[data-remove-post]').forEach((button) => {
    button.addEventListener('click', () => removePost(Number(button.dataset.removePost), button));
  });
  document.querySelectorAll('[data-reactivate]').forEach((button) => {
    button.addEventListener('click', () =>
      reactivate(Number(button.dataset.reactivate), button.dataset.name, button),
    );
  });

  document.querySelectorAll('.review-proof').forEach((image) => {
    image.addEventListener('error', () => {
      image.replaceWith(
        Object.assign(document.createElement('p'), {
          className: 'hint',
          textContent: 'The proof photo could not be loaded.',
        }),
      );
    });
  });
}

async function dismiss(id, button) {
  if (actionBusy) return;
  actionBusy = true;
  button.disabled = true;
  button.textContent = 'Dismissing...';
  try {
    await api.dismissFlag(id);
    showToast('Flag dismissed.', 'success');
    await load({ silent: true });
  } catch (error) {
    showToast(error.message, 'error');
    if (error.status === 409) await load({ silent: true });
  } finally {
    actionBusy = false;
  }
}

async function removePost(id, button) {
  if (actionBusy) return;
  if (
    !window.confirm(
      'Remove this post? It disappears from the feed, active reservations are cancelled, and open flags on it are closed.',
    )
  ) {
    return;
  }
  actionBusy = true;
  button.disabled = true;
  button.textContent = 'Removing...';
  try {
    await api.removePost(id);
    showToast('Post removed and open flags closed.', 'success');
    await load({ silent: true });
  } catch (error) {
    showToast(error.message, 'error');
    if (error.status === 404) await load({ silent: true });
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
    renderLoading(app, 'Loading abuse reports...');
  }
  try {
    const data = await api.getAbuseFlags();
    flags = data.flags || [];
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
  const user = await initPage({ active: 'abuse', role: 'admin' });
  if (!user) return;
  load();
})();
