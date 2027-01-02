import { api, escapeHtml, mediaUrl, openAuthModal, platesLabel, showToast } from './common.js';

const root = document.createElement('div');
root.innerHTML = `
  <button class="ai-fab" type="button" aria-label="Open FoodZone Assistant" aria-expanded="false">AI</button>
  <section class="ai-box hidden" aria-label="FoodZone Assistant">
    <div class="ai-head">
      <strong>FoodZone Assistant</strong>
      <button class="ai-close" type="button" aria-label="Close assistant">&times;</button>
    </div>
    <div class="ai-log" aria-live="polite">
      <p class="ai-bot">Hello! Tell me what you need, for example "4 plates of rice nearby".</p>
    </div>
    <form class="ai-form">
      <input class="input" maxlength="200" autocomplete="off" aria-label="Your food request" placeholder="Type your request" />
      <button class="btn btn--soft btn--small hidden" type="button" data-mic>Speak</button>
      <button class="btn btn--primary btn--small" type="submit">Send</button>
    </form>
    <p class="ai-note">Your words may be processed by an AI or browser speech service.</p>
  </section>
`;
document.body.appendChild(root);

const fab = root.querySelector('.ai-fab');
const box = root.querySelector('.ai-box');
const log = root.querySelector('.ai-log');
const form = root.querySelector('.ai-form');
const input = form.querySelector('input');
const sendButton = form.querySelector('[type="submit"]');
const micButton = form.querySelector('[data-mic]');

function toggle(open) {
  box.classList.toggle('hidden', !open);
  fab.classList.toggle('hidden', open);
  fab.setAttribute('aria-expanded', String(open));
  if (open) input.focus();
}
fab.addEventListener('click', () => toggle(true));
root.querySelector('.ai-close').addEventListener('click', () => {
  window.speechSynthesis?.cancel();
  toggle(false);
});

function addMessage(text, who) {
  const line = document.createElement('p');
  line.className = who === 'user' ? 'ai-user' : 'ai-bot';
  line.textContent = text;
  log.appendChild(line);
  log.scrollTop = log.scrollHeight;
  return line;
}

// ---- location ------------------------------------------------------------
function savedLocation() {
  try {
    const saved = JSON.parse(localStorage.getItem('foodzone:location') || 'null');
    return saved ? { lat: saved.lat, lng: saved.lng } : null;
  } catch {
    return null;
  }
}

function askLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    return navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { timeout: 12000, maximumAge: 60000 },
    );
  });
}

// ---- countdowns ------------------------------------------------------------
// The assistant has its own clock, so the feed refreshing does not stop it.
let clockOffset = 0;
function tick() {
  log.querySelectorAll('[data-ai-expires]').forEach((el) => {
    const left = Math.floor((new Date(el.dataset.aiExpires).getTime() - (Date.now() + clockOffset)) / 1000);
    if (left <= 0) {
      el.textContent = 'Expired';
      const button = el.closest('.ai-card').querySelector('button');
      button.disabled = true;
      return;
    }
    const h = Math.floor(left / 3600);
    const m = Math.floor((left % 3600) / 60);
    const s = String(left % 60).padStart(2, '0');
    el.textContent = h ? `${h}h ${m}m left` : `${m}:${s} left`;
  });
}
window.setInterval(tick, 1000);

// ---- results ---------------------------------------------------------------
function addCard(post, plates) {
  const card = document.createElement('article');
  card.className = 'ai-card';
  const distance = post.distance_km === null ? '' : ` &middot; ${Number(post.distance_km).toFixed(1)} km`;
  card.innerHTML = `
    <img src="${escapeHtml(mediaUrl(post.photo))}" alt="${escapeHtml(post.food_type)}" />
    <div>
      <strong>${escapeHtml(post.food_type)}</strong>
      <span>${escapeHtml(post.hall.name)}</span>
      <span>${escapeHtml(post.hall.address)}${distance}</span>
      <span>${escapeHtml(platesLabel(post.plates_available))} left &middot; <b data-ai-expires="${escapeHtml(post.expires_at)}"></b></span>
      <button class="btn btn--primary btn--small" type="button">Reserve</button>
    </div>
  `;
  const button = card.querySelector('button');
  button.addEventListener('click', () => openPost(post, plates, button));
  log.appendChild(card);
}

// Nothing is reserved here. The post page asks for plates and "Confirm Reserve".
const CONTINUE_KEY = 'foodzone:continue';
const postUrl = (id, plates) => `/reserve.html?id=${Number(id)}&plates=${Number(plates)}`;

async function openPost(post, plates, button) {
  button.disabled = true;
  const me = await api.me().catch((error) => (error.status === 401 ? { user: null } : null));
  button.disabled = false;
  if (!me) {
    showToast('Could not check your sign-in. Please try again.', 'error');
    return;
  }
  if (!me.user) {
    // Remember the choice, so it continues after signing in.
    sessionStorage.setItem(CONTINUE_KEY, JSON.stringify({ id: post.id, plates, at: Date.now() }));
    openAuthModal({ initialTab: 'receiver' });
    return;
  }
  if (me.user.role !== 'receiver') {
    showToast('Only receiver accounts can reserve plates.', 'error');
    return;
  }
  window.location.href = postUrl(post.id, plates);
}

async function continueAfterSignIn() {
  let saved = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(CONTINUE_KEY) || 'null');
  } catch {
    saved = null;
  }
  if (!saved) return;
  const me = await api.me().catch(() => null);
  if (me?.user?.role !== 'receiver') return;
  sessionStorage.removeItem(CONTINUE_KEY);
  if (Date.now() - saved.at < 3 * 60 * 1000) window.location.href = postUrl(saved.id, saved.plates);
}
continueAfterSignIn();

let busy = false;
async function ask(text, byVoice = false) {
  if (busy) return;
  if (text.length < 2) {
    addMessage('Please write at least 2 characters.', 'bot');
    return;
  }
  busy = true;
  sendButton.disabled = true;
  input.value = '';
  log.querySelectorAll('.ai-card').forEach((card) => card.remove());
  addMessage(text, 'user');
  const waiting = addMessage('Searching...', 'bot');
  try {
    let data = await api.askAssistant({ text, ...(savedLocation() || {}) });
    if (data.needs_location) {
      const location = await askLocation();
      if (location) data = await api.askAssistant({ text, ...location });
    }
    waiting.textContent = data.reply;
    clockOffset = new Date(data.server_now).getTime() - Date.now();
    data.matches.forEach((post) => addCard(post, data.suggested_plates));
    tick();
    if (byVoice && window.speechSynthesis) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(data.reply));
    }
  } catch (error) {
    waiting.textContent = error.message || 'Something went wrong. Please try again.';
  } finally {
    busy = false;
    sendButton.disabled = false;
    log.scrollTop = waiting.offsetTop - log.offsetTop;
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  ask(input.value.trim());
});

// ---- voice -----------------------------------------------------------------
// Optional. The text box stays usable whatever happens to the microphone.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Recognition) {
  micButton.classList.remove('hidden');
  const reset = () => {
    micButton.disabled = false;
    micButton.textContent = 'Speak';
  };
  micButton.addEventListener('click', () => {
    try {
      const recognition = new Recognition();
      recognition.lang = 'en-PK';
      recognition.onresult = (event) => ask(event.results[0][0].transcript.trim().slice(0, 200), true);
      recognition.onerror = () => addMessage('I could not hear you. Please type your request.', 'bot');
      recognition.onend = reset;
      micButton.disabled = true;
      micButton.textContent = 'Listening...';
      recognition.start();
    } catch {
      reset();
      addMessage('Voice is not available. Please type your request.', 'bot');
    }
  });
}

if (!Recognition) addMessage('Voice is not available in this browser. Please type your request.', 'bot');