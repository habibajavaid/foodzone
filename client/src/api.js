const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

let unauthorizedHandler = () => {};

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : () => {};
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request(path, options = {}) {
  const { method = 'GET', body, form = false, silent401 = false } = options;
  const fetchOptions = {
    method,
    credentials: 'include',
    headers: {},
  };

  if (form) {
    fetchOptions.body = body;
  } else if (body !== undefined) {
    fetchOptions.headers['Content-Type'] = 'application/json';
    fetchOptions.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, fetchOptions);
  } catch (err) {
    throw new ApiError('Cannot reach the server. Is the API running on port 5000?', 0);
  }

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (err) {
      data = null;
    }
  }

  if (response.status === 401) {
    if (!silent401) unauthorizedHandler();
    throw new ApiError((data && data.error) || 'Please sign in to continue', 401);
  }

  if (!response.ok) {
    throw new ApiError((data && data.error) || 'Something went wrong. Please try again.', response.status);
  }

  return data;
}

function queryString(params) {
  const pairs = [];
  for (const [key, value] of Object.entries(params || {})) {
    if (value === undefined || value === null || value === '') continue;
    pairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  }
  return pairs.length ? `?${pairs.join('&')}` : '';
}

export const api = {
  me: () => request('/api/me', { silent401: true }),
  logout: () => request('/api/logout', { method: 'POST' }),

  sendOtp: (phone, purpose = 'login') =>
    request('/api/otp/send', { method: 'POST', body: { phone, purpose } }),
  loginPhone: (payload) => request('/api/login', { method: 'POST', body: payload }),
  loginAdmin: (payload) =>
    request('/api/login', { method: 'POST', body: { mode: 'admin', ...payload } }),

  getPosts: (location) => request(`/api/posts${queryString(location || {})}`),
  getPost: (id) => request(`/api/posts/${id}`),
  reserve: (postId, plates) =>
    request('/api/reservations', { method: 'POST', body: { post_id: postId, plates } }),
  getActiveReservation: () => request('/api/reservations/active'),
  collect: (id, formData) =>
    request(`/api/reservations/${id}/collect`, { method: 'POST', form: true, body: formData }),
  cancelReservation: (id) =>
    request(`/api/reservations/${id}/cancel`, { method: 'POST' }),
  getPickups: () => request('/api/me/pickups'),
  flagPost: (id, reason) =>
    request(`/api/posts/${id}/flag`, { method: 'POST', body: { reason } }),

  registerHall: (payload) =>
    request('/api/halls/register', { method: 'POST', body: payload }),
  getHallMe: () => request('/api/hall/me'),
  createHallPost: (formData) =>
    request('/api/hall/posts', { method: 'POST', form: true, body: formData }),
  getHallPosts: () => request('/api/hall/posts'),
  getHallPost: (id) => request(`/api/hall/posts/${id}`),
  getHallReport: (id) => request(`/api/hall/posts/${id}/report`),
  handover: (id) => request(`/api/hall/reservations/${id}/handover`, { method: 'POST' }),

  getLeaderboard: () => request('/api/leaderboard'),

  getPendingHalls: () => request('/api/admin/pending-halls'),
  approveHall: (id) => request(`/api/admin/halls/${id}/approve`, { method: 'POST' }),
  rejectHall: (id) => request(`/api/admin/halls/${id}/reject`, { method: 'POST' }),
  getSuspendedReceivers: () => request('/api/admin/suspended'),
  reactivateReceiver: (id) =>
    request(`/api/admin/receivers/${id}/reactivate`, { method: 'POST' }),
  getAbuseFlags: () => request('/api/admin/abuse'),
  dismissFlag: (id) => request(`/api/admin/abuse/${id}/dismiss`, { method: 'POST' }),
  removePost: (id) => request(`/api/admin/posts/${id}/remove`, { method: 'POST' }),
};

export function mediaUrl(photo) {
  if (!photo) return null;
  if (/^https?:\/\//i.test(photo)) return photo;
  return `${API_BASE}${photo}`;
}

export { API_BASE };
