import { api, $, openAuthModal, setBusy, showToast } from './common.js';

const form = $('#assistant-form');
const input = $('#assistant-input');
const askButton = $('#assistant-ask');
const micButton = $('#assistant-mic');
const answer = $('#assistant-answer');
const replyText = $('#assistant-reply');
const confirmButton = $('#assistant-confirm');

let suggestion = null;

// The same saved location that the food feed uses.
function savedLocation() {
  try {
    const saved = JSON.parse(localStorage.getItem('foodzone:location') || 'null');
    return saved ? { lat: saved.lat, lng: saved.lng } : {};
  } catch {
    return {};
  }
}

function speak(text) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

async function ask({ byVoice = false } = {}) {
  const text = input.value.trim();
  if (text.length < 2 || askButton.disabled) return;

  suggestion = null;
  confirmButton.classList.add('hidden');
  setBusy(askButton, true, 'Searching...');
  try {
    const data = await api.askAssistant({ text, ...savedLocation() });
    suggestion = data.suggestion;
    replyText.textContent = data.reply;
    answer.classList.remove('hidden');
    confirmButton.classList.toggle('hidden', !suggestion);
    if (byVoice) speak(data.reply);
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    setBusy(askButton, false);
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  ask();
});

// Nothing is reserved until the person presses this button.
confirmButton.addEventListener('click', async () => {
  if (!suggestion) return;
  setBusy(confirmButton, true, 'Reserving...');
  try {
    const { user } = await api.me().catch(() => ({ user: null }));
    if (!user) {
      openAuthModal({ initialTab: 'receiver' });
      return;
    }
    if (user.role !== 'receiver') {
      showToast('Only receiver accounts can reserve plates.', 'error');
      return;
    }
    await api.reserve(suggestion.post.id, suggestion.plates);
    showToast('Reserved. Collect within 20 minutes.', 'success');
    window.location.href = '/pickup.html';
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    setBusy(confirmButton, false);
  }
});

// Voice works only in some browsers. Typing always works.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Recognition) {
  micButton.classList.remove('hidden');
  micButton.addEventListener('click', () => {
    const recognition = new Recognition();
    recognition.lang = 'en-PK';
    recognition.onresult = (event) => {
      input.value = event.results[0][0].transcript.slice(0, 200);
      ask({ byVoice: true });
    };
    recognition.onerror = () => showToast('Could not hear you. Please type instead.', 'error');
    recognition.onend = () => {
      micButton.disabled = false;
      micButton.textContent = 'Speak';
    };
    micButton.disabled = true;
    micButton.textContent = 'Listening...';
    recognition.start();
  });
}
