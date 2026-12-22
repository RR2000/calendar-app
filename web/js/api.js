// The backend (repo calendar-backend) on the same origin: /api and /auth. The session is an HttpOnly cookie; every
// change sends the header X-Calendar (a page of another site cannot), and nothing is kept in the browser.
import { t } from './i18n.js';

export class ApiError extends Error {
  constructor(status, body) {
    super((body && body.message) || `HTTP ${status}`);
    this.status = status;
    this.code = body && body.error;
    this.field = body && body.field;
  }
}

async function call(method, path, body) {
  const opts = { method, headers: { Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store' };
  if (method !== 'GET') {
    opts.headers['X-Calendar'] = '1';
    opts.headers['Content-Type'] = 'application/json';
    if (body !== undefined) opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, opts);
  } catch {
    throw new ApiError(0, { error: 'offline', message: t('No connection: check the network and try again.') });
  }
  let data = null;
  if (res.status !== 204) {
    try { data = await res.json(); } catch { /* empty body */ }
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

const part = (s) => encodeURIComponent(s);
const q = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();

export const api = {
  me: () => call('GET', '/api/v1/me'),
  calendars: () => call('GET', '/api/v1/calendars'),
  events: (from, to, calendar) => call('GET', `/api/v1/events?${q({ from, to, calendar })}`),
  create: (body) => call('POST', '/api/v1/events', body),
  update: (ev, body) => call('PUT', `/api/v1/events/${part(ev.calendar)}/${part(ev.href)}`, body),
  remove: (ev) => call('DELETE', `/api/v1/events/${part(ev.calendar)}/${part(ev.href)}?${q({ etag: ev.etag })}`),
  logout: () => call('POST', '/auth/logout'),
};
