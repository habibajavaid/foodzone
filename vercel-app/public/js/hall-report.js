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
  renderState,
  startAllCountdowns,
  statusLabel,
  statusTone,
} from './common.js';

const app = $('#app');
const postId = Number(new URLSearchParams(window.location.search).get('id'));

function renderReport(data) {
  const { report, reservations, server_now: serverNow } = data;
  const post = report.post;
  const image = mediaUrl(post.photo);
  const percent = report.posted_plates
    ? Math.min(100, Math.round((report.collected_plates / report.posted_plates) * 100))
    : 0;

  app.innerHTML = `
    <p class="mb-0"><a href="/hall-live.html">&larr; Back to live dashboard</a></p>

    <header class="dashboard-head mt-24">
      <div>
        <p class="eyebrow">Food post report</p>
        <h1>${escapeHtml(post.food_type)}</h1>
        <p>Posted ${escapeHtml(formatDateTime(post.created_at))} &middot;
          <span class="badge badge--${statusTone(report.status)}">${escapeHtml(statusLabel(report.status))}</span>
        </p>
      </div>
      <a class="btn btn--ghost" href="/hall-live.html">Live dashboard</a>
    </header>

    <div class="detail-grid">
      <div class="detail-media">
        <img src="${escapeHtml(image)}" alt="${escapeHtml(post.food_type)}" decoding="async" />
      </div>
      <div class="detail-body">
        <p class="eyebrow">Plates rescued</p>
        <h2>${report.collected_plates} of ${report.posted_plates} plates collected</h2>
        <div class="progress" aria-label="${percent}% collected">
          <div class="progress-bar" style="width: ${percent}%"></div>
        </div>
        <p class="hint">${percent}% of the posted plates were actually collected.</p>

        <div class="meta-list">
          <div class="meta"><span>Posted plates</span><strong>${report.posted_plates}</strong></div>
          <div class="meta"><span>Collected</span><strong>${report.collected_plates}</strong></div>
          <div class="meta"><span>Still reserved</span><strong>${report.reserved_plates}</strong></div>
          <div class="meta"><span>Missed</span><strong>${report.expired_plates}</strong></div>
          <div class="meta"><span>Cancelled</span><strong>${report.cancelled_plates}</strong></div>
          <div class="meta"><span>Left over</span><strong>${report.left_over_plates}</strong></div>
          <div class="meta"><span>Points earned</span><strong>${report.points_earned}</strong></div>
          <div class="meta"><span>Pickup window</span><strong>${post.pickup_window} minutes</strong></div>
        </div>
      </div>
    </div>

    <section class="panel mt-24">
      <div class="panel-head">
        <div>
          <p class="eyebrow">Reservations</p>
          <h2>Everyone who reserved this post</h2>
        </div>
        <span class="badge badge--slate">${reservations.length} total</span>
      </div>
      <div class="panel-body">
        ${
          reservations.length
            ? `<div class="table-wrap">
                 <table class="table">
                   <thead>
                     <tr>
                       <th>Receiver</th>
                       <th>Plates</th>
                       <th>Status</th>
                       <th>Reserved at</th>
                       <th>Collect by</th>
                       <th>Collected at</th>
                       <th>Timer</th>
                     </tr>
                   </thead>
                   <tbody>
                     ${reservations
                       .map(
                         (row) => `
                           <tr>
                             <td>${escapeHtml(row.receiver_first_name)}</td>
                             <td class="num">${row.plates}</td>
                             <td><span class="badge badge--${statusTone(row.status)}">${escapeHtml(statusLabel(row.status))}</span></td>
                             <td>${escapeHtml(formatDateTime(row.created_at))}</td>
                             <td>${escapeHtml(formatDateTime(row.expires_at))}</td>
                             <td>${row.collected_at ? escapeHtml(formatDateTime(row.collected_at)) : '—'}</td>
                             <td>${
                               row.status === 'reserved'
                                 ? `<span class="timer" data-countdown data-expires="${escapeHtml(row.expires_at)}">Calculating...</span>`
                                 : '—'
                             }</td>
                           </tr>
                         `,
                       )
                       .join('')}
                   </tbody>
                 </table>
               </div>`
            : `<div class="state state--empty">
                 <div class="state-card">
                   <h2>No reservations</h2>
                   <p>No one reserved this food post. The plates were not collected.</p>
                 </div>
               </div>`
        }
      </div>
    </section>
  `;

  startAllCountdowns(app, serverNow, () => window.location.reload());
}

async function load() {
  if (!postId || Number.isNaN(postId)) {
    renderState(app, {
      title: 'Post not found',
      message: 'The report link is missing a post id.',
      actionHtml: '<a class="btn btn--primary" href="/hall-live.html">Back to dashboard</a>',
    });
    return;
  }
  renderLoading(app, 'Building the food post report...');
  try {
    const data = await api.getHallReport(postId);
    renderReport(data);
  } catch (error) {
    if (error.status === 404) {
      renderState(app, {
        title: 'Post not found',
        message: 'This post does not belong to your hall, or it no longer exists.',
        actionHtml: '<a class="btn btn--primary" href="/hall-live.html">Back to dashboard</a>',
      });
      return;
    }
    renderError(app, error, 'Try again');
    const retry = $('#retry-button');
    if (retry) retry.addEventListener('click', load);
  }
}

(async () => {
  const user = await initPage({ active: 'hall-live', role: 'hall' });
  if (!user) return;
  load();
})();
