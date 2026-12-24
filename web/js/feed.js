import {
  api,
  $,
  debounce,
  escapeHtml,
  initPage,
  mediaUrl,
  minutesSince,
  platesLabel,
  renderError,
  renderLoading,
  renderState,
  showToast,
  startAllCountdowns,
} from './common.js';

const LOCATION_KEY = 'foodzone:location';
const grid = $('#feed-grid');
const stateBox = $('#feed-state');
const statsBox = $('#feed-stats');
const searchInput = $('#search-input');
const locateButton = $('#locate-btn');
const clearButton = $('#clear-location');
const locationNote = $('#location-note');

const state = {
  lat: null,
  lng: null,
  posts: [],
  serverNow: null,
  search: '',
  loading: false,
};

function loadSavedLocation() {
  try {
    const saved = JSON.parse(localStorage.getItem(LOCATION_KEY) || 'null');
    if (saved && Number.isFinite(saved.lat) && Number.isFinite(saved.lng)) {
      state.lat = saved.lat;
      state.lng = saved.lng;
      locationNote.textContent = 'Using your saved location. Showing live posts within 3 km.';
    }
  } catch {
    localStorage.removeItem(LOCATION_KEY);
  }
}

function saveLocation() {
  if (state.lat === null || state.lng === null) {
    localStorage.removeItem(LOCATION_KEY);
    return;
  }
  localStorage.setItem(LOCATION_KEY, JSON.stringify({ lat: state.lat, lng: state.lng }));
}

function postMatches(post) {
  const needle = state.search.trim().toLowerCase();
  if (!needle) return true;
  return [post.food_type, post.notes, post.hall.name, post.hall.address]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(needle);
}

function updateStats(posts) {
  const plates = posts.reduce((sum, post) => sum + Number(post.plates_available || 0), 0);
  const halls = new Set(posts.map((post) => post.hall.id)).size;
  statsBox.innerHTML = `
    <div class="stat"><strong>${posts.length}</strong><span>Live posts</span></div>
    <div class="stat"><strong>${plates}</strong><span>Plates free</span></div>
    <div class="stat"><strong>${halls}</strong><span>Halls helping</span></div>
  `;
}

function cardHtml(post) {
  const distance =
    post.distance_km === null || post.distance_km === undefined
      ? 'Lahore'
      : `${Number(post.distance_km).toFixed(1)} km away`;
  const cooked = minutesSince(post.cooked_at);
  const cookedText = cooked < 1 ? 'Cooked just now' : `Cooked ${cooked} min ago`;
  const image = mediaUrl(post.photo);
  const almostGone = Number(post.plates_available) <= 5;

  return `
    <article class="food-card">
      <a class="food-media" href="/reserve.html?id=${post.id}" aria-label="Open ${escapeHtml(post.food_type)}">
        <img src="${escapeHtml(image)}" alt="${escapeHtml(post.food_type)}" decoding="async" />
        <span class="badge badge--green food-badge">Live</span>
      </a>
      <div class="food-body">
        <div class="food-top">
          <span class="food-hall">${escapeHtml(post.hall.name)}</span>
          <span class="food-distance">${escapeHtml(distance)}</span>
        </div>
        <h3 class="food-title"><a href="/reserve.html?id=${post.id}">${escapeHtml(post.food_type)}</a></h3>
        <p class="food-notes">${escapeHtml(post.notes || post.hall.address)}</p>
        <div class="food-meta">
          <span>${escapeHtml(platesLabel(post.plates_available))} left</span>
          <span>${escapeHtml(cookedText)}</span>
          ${almostGone ? '<span>Almost gone</span>' : ''}
        </div>
        <div class="food-foot">
          <span class="timer" data-countdown data-expires="${escapeHtml(post.expires_at)}">Calculating...</span>
          <a class="btn btn--primary btn--small" href="/reserve.html?id=${post.id}">Reserve</a>
        </div>
      </div>
    </article>
  `;
}

function renderFeed() {
  const posts = state.posts.filter(postMatches);
  updateStats(state.posts);

  if (!posts.length) {
    grid.innerHTML = '';
    renderState(stateBox, {
      title: state.search ? 'No matching food posts' : 'No live food right now',
      message: state.search
        ? 'Try a different food, hall, or area.'
        : 'Halls post surplus food when weddings finish. Check back soon.',
      tone: 'empty',
      actionHtml: state.search
        ? '<button class="btn btn--soft" type="button" id="clear-search">Clear search</button>'
        : '<a class="btn btn--soft" href="/leaderboard.html">See the leaderboard</a>',
    });
    const clearSearch = $('#clear-search');
    if (clearSearch) {
      clearSearch.addEventListener('click', () => {
        state.search = '';
        searchInput.value = '';
        renderFeed();
      });
    }
    return;
  }

  stateBox.classList.add('hidden');
  stateBox.innerHTML = '';
  grid.innerHTML = posts.map(cardHtml).join('');
  startAllCountdowns(grid, state.serverNow, debounce(() => loadFeed({ silent: true }), 600));
}

async function loadFeed({ silent = false } = {}) {
  if (state.loading) return;
  state.loading = true;

  if (!silent && !state.posts.length) {
    stateBox.classList.remove('hidden');
    renderLoading(stateBox, 'Finding live posts...');
  }

  try {
    const data = await api.getPosts(
      state.lat !== null && state.lng !== null
        ? { lat: state.lat, lng: state.lng }
        : {},
    );
    state.posts = data.posts || [];
    state.serverNow = data.server_now;
    renderFeed();
  } catch (error) {
    stateBox.classList.remove('hidden');
    renderError(stateBox, error, 'Try again');
    const retry = $('#retry-button');
    if (retry) retry.addEventListener('click', () => loadFeed());
  } finally {
    state.loading = false;
  }
}

function useMyLocation() {
  if (!navigator.geolocation) {
    showToast('Your browser does not support location.', 'error');
    return;
  }
  locateButton.disabled = true;
  locateButton.textContent = 'Getting location...';
  navigator.geolocation.getCurrentPosition(
    (position) => {
      state.lat = position.coords.latitude;
      state.lng = position.coords.longitude;
      saveLocation();
      locationNote.textContent = 'Showing live posts within 3 km of you, nearest first.';
      locateButton.disabled = false;
      locateButton.textContent = 'Update my location';
      state.posts = [];
      loadFeed();
    },
    (error) => {
      locateButton.disabled = false;
      locateButton.textContent = 'Use my location';
      showToast(
        error.code === error.PERMISSION_DENIED
          ? 'Location permission was denied. You can still browse all Lahore.'
          : 'Could not get your location. Browse all Lahore instead.',
        'error',
      );
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
  );
}

locateButton.addEventListener('click', useMyLocation);

clearButton.addEventListener('click', () => {
  state.lat = null;
  state.lng = null;
  saveLocation();
  locationNote.textContent = 'Showing every live post in Lahore, soonest expiry first.';
  locateButton.textContent = 'Use my location';
  state.posts = [];
  loadFeed();
});

searchInput.addEventListener(
  'input',
  debounce(() => {
    state.search = searchInput.value;
    if (state.posts.length) renderFeed();
  }, 180),
);

(async () => {
  await initPage({ active: 'feed' });
  loadSavedLocation();
  loadFeed();
  window.setInterval(() => {
    if (!document.hidden) loadFeed({ silent: true });
  }, 20000);
})();