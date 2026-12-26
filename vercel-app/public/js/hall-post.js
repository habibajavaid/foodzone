import {
  api,
  $,
  escapeHtml,
  fromKarachiInputValue,
  initPage,
  renderState,
  setBusy,
  setFormMessage,
  showToast,
  statusLabel,
  statusTone,
  toKarachiInputValue,
} from './common.js';

const gate = $('#hall-gate');
const panel = $('#post-panel');
const form = $('#post-form');
const cookedInput = $('#cooked-at');
const photoInput = $('#photo');
const preview = $('#photo-preview');
const submitButton = $('#post-submit');
const statusBox = $('#form-status');

function gateForHall(hall) {
  const tone = statusTone(hall.status);
  const message =
    hall.status === 'pending'
      ? 'Your hall is waiting for admin approval. You can post food as soon as it is approved.'
      : hall.status === 'rejected'
        ? 'This hall was rejected by an admin. Contact the admin if you think this is a mistake.'
        : 'This hall cannot post food right now.';

  gate.classList.remove('hidden');
  renderState(gate, {
    title: `${hall.name} is ${statusLabel(hall.status).toLowerCase()}`,
    message,
    tone: 'empty',
    actionHtml: `
      <div class="state-actions">
        <a class="btn btn--primary" href="/hall-live.html">Open dashboard</a>
        <a class="btn btn--ghost" href="/index.html">Back to feed</a>
      </div>
    `,
  });
  gate.classList.add(`status-${tone}`);
}

function prepareForm() {
  panel.classList.remove('hidden');
  gate.classList.add('hidden');

  const now = new Date();
  cookedInput.min = toKarachiInputValue(new Date(now.getTime() - 180 * 60 * 1000));
  cookedInput.max = toKarachiInputValue(now);
  cookedInput.value = toKarachiInputValue(new Date(now.getTime() - 5 * 60 * 1000));
}

photoInput.addEventListener('change', () => {
  if (preview.dataset.url) URL.revokeObjectURL(preview.dataset.url);
  const file = photoInput.files && photoInput.files[0];
  if (!file) {
    preview.classList.add('hidden');
    preview.removeAttribute('src');
    return;
  }
  const url = URL.createObjectURL(file);
  preview.dataset.url = url;
  preview.src = url;
  preview.classList.remove('hidden');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  setFormMessage(statusBox, '');

  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }

  const cookedIso = fromKarachiInputValue(cookedInput.value);
  if (!cookedIso) {
    setFormMessage(statusBox, 'Enter a valid cooked time.', 'error');
    return;
  }

  const cookedMs = new Date(cookedIso).getTime();
  const nowMs = Date.now();
  if (cookedMs > nowMs) {
    setFormMessage(statusBox, 'Cooked time cannot be in the future.', 'error');
    return;
  }
  if (nowMs - cookedMs > 180 * 60 * 1000) {
    setFormMessage(statusBox, 'Food cooked more than 3 hours ago cannot be posted.', 'error');
    return;
  }

  const photo = photoInput.files && photoInput.files[0];
  if (!photo) {
    setFormMessage(statusBox, 'A food photo is required.', 'error');
    return;
  }

  const formData = new FormData();
  formData.append('food_type', $('#food-type').value.trim());
  formData.append('plates_total', $('#plates-total').value);
  formData.append('pickup_window', $('#pickup-window').value);
  formData.append('cooked_at', cookedIso);
  formData.append('notes', $('#notes').value.trim());
  formData.append('fresh_confirmed', 'true');
  formData.append('photo', photo);

  setBusy(submitButton, true, 'Publishing...');
  try {
    await api.createHallPost(formData);
    setFormMessage(statusBox, 'Food post published. Opening the live dashboard...', 'success');
    showToast('Food post is live in the feed.', 'success');
    window.setTimeout(() => {
      window.location.href = '/hall-live.html';
    }, 600);
  } catch (error) {
    setFormMessage(statusBox, error.message, 'error');
    setBusy(submitButton, false);
    if (error.status === 403) {
      window.setTimeout(() => window.location.reload(), 1200);
    }
  }
});

(async () => {
  const user = await initPage({ active: 'hall-post', role: 'hall' });
  if (!user) return;

  try {
    const data = await api.getHallMe();
    if (data.hall.status !== 'approved') {
      gateForHall(data.hall);
      return;
    }
    prepareForm();
  } catch (error) {
    gate.classList.remove('hidden');
    renderState(gate, {
      title: 'Could not load your hall',
      message: error.message,
      tone: 'error',
      actionHtml: `<button class="btn btn--soft" type="button" id="retry-hall">Try again</button>`,
    });
    const retry = $('#retry-hall');
    if (retry) {
      retry.addEventListener('click', () => {
        gate.innerHTML = `<span class="spinner"></span><p>Checking approval...</p>`;
        gate.className = 'state state--loading';
        window.setTimeout(() => window.location.reload(), 100);
      });
    }
  }
})();