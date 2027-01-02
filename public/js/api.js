// Small fetch wrapper for the existing Express API.
// credentials: 'include' lets the browser send the HttpOnly session cookie.

const host = window.location.hostname || 'localhost';
// On HTTPS the static server proxies /api and /media to Express, so calls stay same-origin
// (an HTTPS page cannot share a SameSite=Lax cookie with a plain-HTTP API on another port).
// Set window.FOODZONE_API before this module loads when deploying behind a real proxy.
const DEFAULT_BASE =
  window.location.protocol === 'https:' ? window.location.origin : `http://${host}:5000`;
export const API_BASE = (window.FOODZONE_API || DEFAULT_BASE).replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

async function request(path, { method = 'GET', body, headers = {} } = {}) {
  const options = {
    method,
    credentials: 'include',
    headers: { ...headers },
  };

  if (body !== undefined) {
    if (body instanceof FormData) {
      options.body = body;
    } else {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, options);
  } catch {
    throw new ApiError(
      'Cannot reach the API. Start the server on port 5000 and try again.',
      0,
      null,
    );
  }

  const contentType = response.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null);
  } else {
    data = await response.text().catch(() => '');
  }

  if (!response.ok) {
    const message =
      (data && data.error) ||
      (typeof data === 'string' && data) ||
      `Request failed (${response.status})`;
    throw new ApiError(message, response.status, data);
  }

  return data;
}

const qs = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, value);
    }
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

export const api = {
  me: () => request('/api/me'),
  logout: () => request('/api/logout', { method: 'POST' }),

  sendOtp: (phone, purpose = 'login') =>
    request('/api/otp/send', { method: 'POST', body: { phone, purpose } }),

  loginPhone: (phone, otp, firstName, as) =>
    request('/api/login', {
      method: 'POST',
      body: { phone, otp, first_name: firstName || undefined, as },
    }),

  loginAdmin: (username, password) =>
    request('/api/login', { method: 'POST', body: { mode: 'admin', username, password } }),

  getPosts: ({ lat, lng } = {}) => request(`/api/posts${qs({ lat, lng })}`),
  getPost: (id) => request(`/api/posts/${id}`),

  askAssistant: (payload) => request('/api/ai/query', { method: 'POST', body: payload }),

  reserve: (postId, plates) =>
    request('/api/reservations', { method: 'POST', body: { post_id: postId, plates } }),
  getActiveReservation: () => request('/api/reservations/active'),
  collectReservation: (id, formData) =>
    request(`/api/reservations/${id}/collect`, { method: 'POST', body: formData }),
  cancelReservation: (id) =>
    request(`/api/reservations/${id}/cancel`, { method: 'POST' }),
  getMyPickups: () => request('/api/me/pickups'),
  flagPost: (postId, reason) =>
    request(`/api/posts/${postId}/flag`, { method: 'POST', body: { reason } }),

  registerHall: (payload) =>
    request('/api/halls/register', { method: 'POST', body: payload }),
  getHallMe: () => request('/api/hall/me'),
  detectFood: (formData) => request('/api/ai/food-name', { method: 'POST', body: formData }),
  createHallPost: (formData) =>
    request('/api/hall/posts', { method: 'POST', body: formData }),
  getHallPosts: () => request('/api/hall/posts'),
  removeHallPost: (id) => request(`/api/hall/posts/${id}/remove`, { method: 'POST' }),
  getHallPost: (id) => request(`/api/hall/posts/${id}`),
  getHallReport: (id) => request(`/api/hall/posts/${id}/report`),
  handover: (reservationId) =>
    request(`/api/hall/reservations/${reservationId}/handover`, { method: 'POST' }),

  getLeaderboard: () => request('/api/leaderboard'),

  getPendingHalls: () => request('/api/admin/pending-halls'),
  approveHall: (id) => request(`/api/admin/halls/${id}/approve`, { method: 'POST' }),
  rejectHall: (id) => request(`/api/admin/halls/${id}/reject`, { method: 'POST' }),
  getSuspended: () => request('/api/admin/suspended'),
  reactivateReceiver: (id) =>
    request(`/api/admin/receivers/${id}/reactivate`, { method: 'POST' }),
  getAbuseFlags: () => request('/api/admin/abuse'),
  dismissFlag: (id) => request(`/api/admin/abuse/${id}/dismiss`, { method: 'POST' }),
  removePost: (id) => request(`/api/admin/posts/${id}/remove`, { method: 'POST' }),
};

// Public post photos live under /media/posts. Admin proof photos are behind
// /api/admin/proof and still require the admin session cookie.
export function mediaUrl(path) {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}