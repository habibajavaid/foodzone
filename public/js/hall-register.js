import {
  api,
  $,
  escapeHtml,
  initPage,
  setBusy,
  setFormMessage,
  showToast,
} from './common.js';

const form = $('#hall-register-form');
const nameInput = $('#name');
const addressInput = $('#address');
const latInput = $('#lat');
const lngInput = $('#lng');
const phoneInput = $('#phone');
const otpInput = $('#otp');
const sendButton = $('#send-otp');
const submitButton = $('#register-submit');
const useLocationButton = $('#use-location');
const statusBox = $('#form-status');

let cooldown = null;

function startCooldown() {
  let seconds = 30;
  sendButton.disabled = true;
  sendButton.textContent = `${seconds}s`;
  window.clearInterval(cooldown);
  cooldown = window.setInterval(() => {
    seconds -= 1;
    if (seconds <= 0) {
      window.clearInterval(cooldown);
      sendButton.disabled = false;
      sendButton.textContent = 'Send OTP';
    } else {
      sendButton.textContent = `${seconds}s`;
    }
  }, 1000);
}

sendButton.addEventListener('click', async () => {
  const phone = phoneInput.value.trim();
  if (!/^0?3\d{9}$/.test(phone.replaceAll('-', '').replaceAll(' ', ''))) {
    setFormMessage(statusBox, 'Enter a valid Pakistani mobile number, for example 03001234567.', 'error');
    phoneInput.focus();
    return;
  }

  setBusy(sendButton, true, 'Sending...');
  setFormMessage(statusBox, '');
  try {
    const result = await api.sendOtp(phone, 'hall_register');
    setFormMessage(statusBox, `${result.message} Enter the 6 digits below.`, 'success');
    otpInput.focus();
    setBusy(sendButton, false);
    startCooldown();
  } catch (error) {
    setFormMessage(statusBox, error.message, 'error');
  } finally {
    if (!cooldown) setBusy(sendButton, false);
  }
});

useLocationButton.addEventListener('click', () => {
  if (!navigator.geolocation) {
    showToast('Your browser does not support location.', 'error');
    return;
  }
  useLocationButton.disabled = true;
  useLocationButton.textContent = 'Getting location...';
  navigator.geolocation.getCurrentPosition(
    (position) => {
      latInput.value = position.coords.latitude.toFixed(6);
      lngInput.value = position.coords.longitude.toFixed(6);
      useLocationButton.disabled = false;
      useLocationButton.textContent = 'Fill latitude and longitude from my location';
      setFormMessage(statusBox, 'Location filled in. Adjust it if the pin is not on the hall.', 'success');
    },
    () => {
      useLocationButton.disabled = false;
      useLocationButton.textContent = 'Fill latitude and longitude from my location';
      setFormMessage(statusBox, 'Could not get your location. Enter the coordinates manually.', 'error');
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
  );
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  setFormMessage(statusBox, '');

  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }

  const lat = Number(latInput.value);
  const lng = Number(lngInput.value);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    setFormMessage(statusBox, 'Latitude and longitude must be numbers.', 'error');
    return;
  }

  setBusy(submitButton, true, 'Submitting...');
  try {
    await api.registerHall({
      name: nameInput.value.trim(),
      address: addressInput.value.trim(),
      lat,
      lng,
      phone: phoneInput.value.trim(),
      otp: otpInput.value.trim(),
    });
    setFormMessage(statusBox, 'Hall submitted for approval. Opening your dashboard...', 'success');
    showToast('Hall registered. An admin will approve it.', 'success');
    window.setTimeout(() => {
      window.location.href = '/hall-live.html';
    }, 700);
  } catch (error) {
    setFormMessage(statusBox, error.message, 'error');
    setBusy(submitButton, false);
  }
});

(async () => {
  const user = await initPage({ active: 'hall-register' });
  if (user && user.role === 'hall') {
    const notice = document.createElement('div');
    notice.className = 'notice notice--info';
    notice.innerHTML = `You are already signed in as <strong>${escapeHtml(user.name)}</strong>. Registering another hall will sign this browser in as the new hall.`;
    form.before(notice);
  }
})();