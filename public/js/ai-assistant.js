import { api, ApiError, mediaUrl } from './api.js';
import { $, escapeHtml, startCountdown } from './common.js';

export function initAiAssistant() {
  const root = document.getElementById('ai-assistant-root');
  if (!root) return;

  root.innerHTML = `
    <div class="ai-box">
      <div class="ai-head">
        <strong>FoodZone AI Assistant</strong>
        <button type="button" class="btn btn--ghost btn--small" id="ai-close">×</button>
      </div>
      <div class="ai-log" id="ai-log"></div>
      <div class="ai-input-row">
        <input id="ai-input" class="input" placeholder='Say: "4 plate qareeb wali biryani"' />
        <button type="button" class="btn btn--soft btn--small" id="ai-mic" title="Speak">🎤</button>
        <button type="button" class="btn btn--primary btn--small" id="ai-send">Send</button>
      </div>
    </div>
  `;

  const log = $('#ai-log', root);
  const input = $('#ai-input', root);
  const send = $('#ai-send', root);
  const mic = $('#ai-mic', root);

  function addLine(html) {
    const div = document.createElement('div');
    div.className = 'ai-line';
    div.innerHTML = html;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
  }

  async function sendQuery(text) {
    if (!text.trim()) return;
    addLine(`<p class="ai-user">You: ${escapeHtml(text)}</p>`);

    let lat;
    let lng;
    try {
      const pos = await new Promise((resolve, reject) => {
        if (!navigator.geolocation) return reject();
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 3000 });
      });
      lat = pos.coords.latitude;
      lng = pos.coords.longitude;
    } catch {
      // ignore location if denied
    }

    try {
      const res = await api.aiQuery(text, lat, lng);
      addLine(`<p class="ai-bot">Assistant: ${escapeHtml(res.reply)}</p>`);

      if (res.post) {
        const p = res.post;
        const card = document.createElement('div');
        card.className = 'ai-card';
        card.innerHTML = `
          <div class="ai-card-media">
            ${p.photo ? `<img src="${mediaUrl(p.photo)}" alt="${escapeHtml(p.food_type)}" />` : ''}
          </div>
          <div class="ai-card-body">
            <strong>${escapeHtml(p.food_type)}</strong>
            <div class="muted">${escapeHtml(p.hall.name)} — ${escapeHtml(p.hall.address)}</div>
            <div class="ai-meta">
              <span class="badge badge--green">${p.plates_available} plates</span>
              <span class="timer" data-countdown data-expires="${p.expires_at}">…</span>
            </div>
            <button class="btn btn--primary btn--small" type="button" data-ai-reserve="${p.id}" data-plates="${res.suggested_plates}">Reserve ${res.suggested_plates} plates</button>
          </div>
        `;
        log.appendChild(card);
        startCountdown(card.querySelector('[data-countdown]'), p.expires_at);

        card.querySelector('[data-ai-reserve]').addEventListener('click', async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          try {
            const r = await api.reserve(Number(btn.dataset.aiReserve), Number(btn.dataset.plates));
            addLine(`<p class="ai-bot">Reservation confirmed! Pickup from ${escapeHtml(p.hall.name)} within 20 minutes.</p>`);
            window.setTimeout(() => window.location.reload(), 1200);
          } catch (err) {
            addLine(`<p class="ai-error">${escapeHtml(err instanceof ApiError ? err.message : 'Could not reserve')}</p>`);
            btn.disabled = false;
          }
        });
      }
    } catch (err) {
      addLine(`<p class="ai-error">${escapeHtml(err.message || 'AI request failed')}</p>`);
    }
  }

  send.addEventListener('click', () => {
    const t = input.value.trim();
    input.value = '';
    sendQuery(t);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const t = input.value.trim();
      input.value = '';
      sendQuery(t);
    }
  });

  // Voice using Web Speech API (free, browser)
  mic.addEventListener('click', () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      addLine('<p class="ai-error">Voice not supported in this browser. Please type.</p>');
      return;
    }
    const rec = new SpeechRecognition();
    rec.lang = 'en-PK';
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const text = ev.results[0][0].transcript;
      input.value = text;
      sendQuery(text);
    };
    rec.onerror = () => addLine('<p class="ai-error">Voice recognition failed. Try typing.</p>');
    rec.start();
  });
}