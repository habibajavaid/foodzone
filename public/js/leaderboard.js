import {
  api,
  $,
  escapeHtml,
  initPage,
  platesLabel,
  renderError,
  renderLoading,
} from './common.js';

const app = $('#app');

function renderLeaderboard(data) {
  const rows = data.leaderboard || [];
  const mine = data.mine;

  if (!rows.length) {
    app.innerHTML = `
      <header class="page-head">
        <p class="eyebrow">Community impact</p>
        <h1>Leaderboard</h1>
        <p>Every collected plate earns one point for the hall that shared it.</p>
      </header>
      <div class="state state--empty">
        <div class="state-card">
          <h2>No approved halls yet</h2>
          <p>The leaderboard appears once an admin approves a wedding hall.</p>
          <a class="btn btn--primary" href="/hall-register.html">Register a hall</a>
        </div>
      </div>
    `;
    return;
  }

  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);

  app.innerHTML = `
    <header class="page-head">
      <p class="eyebrow">Community impact</p>
      <h1>Halls rescuing the most food</h1>
      <p>One point for every plate a receiver actually collects. Updated live from the database.</p>
    </header>

    ${
      mine
        ? `<div class="notice notice--success">
             <strong>${escapeHtml(mine.name)}</strong> is ranked #${mine.rank} with
             <strong>${escapeHtml(platesLabel(mine.points))}</strong> rescued.
           </div>`
        : `<div class="notice notice--info">
             Is your hall on the list? <a href="/hall-register.html">Register it</a> and start rescuing food.
           </div>`
    }

    <section class="podium" aria-label="Top three halls">
      ${podium
        .map(
          (row) => `
            <article class="podium-card podium-card--${row.rank}">
              <span class="podium-rank">#${row.rank}</span>
              <h3>${escapeHtml(row.name)}</h3>
              <p>${escapeHtml(row.address)}</p>
              <span class="podium-points">${row.points}</span>
              <p>${escapeHtml(platesLabel(row.points))} rescued</p>
            </article>
          `,
        )
        .join('')}
    </section>

    ${
      rest.length
        ? `<section class="panel">
             <div class="panel-head">
               <div>
                 <p class="eyebrow">Ranked list</p>
                 <h2>Ranks 4 to ${rows.length}</h2>
               </div>
             </div>
             <div class="panel-body">
               <div class="leader-list">
                 ${rest
                   .map(
                     (row) => `
                       <div class="leader-row${mine && mine.id === row.id ? ' is-mine' : ''}">
                         <span class="rank">${row.rank}</span>
                         <div class="leader-main">
                           <strong>${escapeHtml(row.name)}</strong>
                           <small>${escapeHtml(row.address)}</small>
                         </div>
                         <span class="leader-points">${row.points} pts</span>
                       </div>
                     `,
                   )
                   .join('')}
               </div>
             </div>
           </section>`
        : ''
    }
  `;
}

async function load() {
  renderLoading(app, 'Counting rescued plates...');
  try {
    const data = await api.getLeaderboard();
    renderLeaderboard(data);
  } catch (error) {
    renderError(app, error, 'Try again');
    const retry = $('#retry-button');
    if (retry) retry.addEventListener('click', load);
  }
}

(async () => {
  await initPage({ active: 'leaderboard' });
  load();
})();