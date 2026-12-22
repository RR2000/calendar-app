// Calendar dates as 'YYYY-MM-DD' strings and times as minutes from midnight, always in the time zone of the calendar
// (from /api/v1/me), whatever the device says. Arithmetic on days goes through Date.UTC: no daylight saving surprises.

let TZ = 'Europe/Rome';
let parts = null;

export function setTimeZone(tz) {
  try {
    parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    TZ = tz;
  } catch {
    parts = null;
  }
}
setTimeZone(TZ);

export const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));

function utc(s) {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (s, n) => fromUtc(utc(s) + n * 86400000);
export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);
export const weekday = (s) => (new Date(utc(s)).getUTCDay() + 6) % 7; // Monday 0 .. Sunday 6
export const startOfWeek = (s) => addDays(s, -weekday(s));
export const startOfMonth = (s) => s.slice(0, 8) + '01';
export function addMonths(s, n) {
  const [y, m] = s.split('-').map(Number);
  return fromUtc(Date.UTC(y, m - 1 + n, 1));
}
export const sameMonth = (a, b) => a.slice(0, 7) === b.slice(0, 7);

// an instant (ISO with offset, or a Date) -> { day, min } on the clock of the calendar
export function wall(instant) {
  const d = instant instanceof Date ? instant : new Date(instant);
  const p = Object.fromEntries((parts || new Intl.DateTimeFormat('en-GB', { hourCycle: 'h23', year: 'numeric',
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })).formatToParts(d).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

export const today = () => wall(new Date()).day;
export const nowMin = () => wall(new Date()).min;
export const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const minOf = (s) => { const [a, b] = s.split(':').map(Number); return a * 60 + b; };

// Intl labels of a calendar day: the day at noon UTC, formatted in UTC, so the device zone never moves it
export function fmtDay(s, locale, opts) {
  return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...opts }).format(new Date(utc(s) + 12 * 3600000));
}
