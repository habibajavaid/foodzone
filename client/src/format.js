const TIME_ZONE = 'Asia/Karachi';

const dateTimeFormatter = new Intl.DateTimeFormat('en-PK', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const timeFormatter = new Intl.DateTimeFormat('en-PK', {
  timeZone: TIME_ZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const dateFormatter = new Intl.DateTimeFormat('en-PK', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function formatDateTime(value) {
  if (!value) return '-';
  return dateTimeFormatter.format(new Date(value));
}

export function formatTime(value) {
  if (!value) return '-';
  return timeFormatter.format(new Date(value));
}

export function formatDate(value) {
  if (!value) return '-';
  return dateFormatter.format(new Date(value));
}

export function minutesSince(value) {
  if (!value) return 0;
  return Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
}

export function platesLabel(count) {
  return `${count} ${Number(count) === 1 ? 'plate' : 'plates'}`;
}

export function statusLabel(status) {
  const labels = {
    live: 'Live now',
    closed: 'Closed',
    removed: 'Removed',
    reserved: 'Reserved',
    collected: 'Collected',
    expired: 'Expired',
    cancelled: 'Cancelled',
    pending: 'Pending approval',
    approved: 'Approved',
    rejected: 'Rejected',
    open: 'Open',
    dismissed: 'Dismissed',
    actioned: 'Actioned',
  };
  return labels[status] || status;
}

export function statusTone(status) {
  if (['live', 'approved', 'collected', 'actioned'].includes(status)) return 'success';
  if (['reserved', 'pending', 'open'].includes(status)) return 'warning';
  if (['expired', 'rejected', 'removed', 'cancelled'].includes(status)) return 'danger';
  return 'neutral';
}

export function initials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() || '').join('') || '?';
}

export function toKarachiInputValue(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  const karachi = new Date(date.getTime() + 5 * 60 * 60 * 1000);
  return karachi.toISOString().slice(0, 16);
}

export function fromKarachiInputValue(value) {
  return new Date(`${value}:00+05:00`);
}
