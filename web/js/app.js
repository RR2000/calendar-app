// The calendar page: sign-in screen, then month, week and day views of the events of /api/v1/events, and a dialog to
// create, change and delete events. Everything is drawn from the data with textContent (dom.js), dates and times are
// those of the calendar's time zone (dates.js), texts in English or Italian (i18n.js).
import { api } from './api.js';
import { announce, h, icon } from './dom.js';
import {
  addDays, addMonths, diffDays, fmtDay, hhmm, isDay, minOf, nowMin, sameMonth, setTimeZone, startOfMonth, startOfWeek,
  today, wall,
} from './dates.js';
import { LANG, LOCALE, t } from './i18n.js';

const HOUR = 48; // px per hour in the week and day views
const narrow = window.matchMedia('(max-width: 40rem)');
const $ = (id) => document.getElementById(id);

const state = {
  me: null,
  calendars: [],
  view: 'month',
  anchor: today(),
  events: [],
  loaded: '',
  banner: null,
  busy: false,
  scrolled: '',
};

// --- start ---------------------------------------------------------------------------------------------------------
document.documentElement.lang = LANG;
staticTexts();
boot();

function staticTexts() {
  document.title = t('Calendar');
  $('skip').textContent = t('Skip to the calendar');
  $('loading-text').textContent = t('Loading...');
  $('brand-name').textContent = t('Calendar');
  $('today').textContent = t('Today');
  const prev = $('prev');
  prev.replaceChildren(icon('prev'));
  prev.setAttribute('aria-label', t('Previous'));
  const next = $('next');
  next.replaceChildren(icon('next'));
  next.setAttribute('aria-label', t('Next'));
  $('views').setAttribute('aria-label', t('View'));
  for (const b of $('views').querySelectorAll('[data-view]')) {
    const name = { month: 'Month', week: 'Week', day: 'Day' }[b.dataset.view];
    b.replaceChildren(icon('check'), h('span', { text: t(name) }));
  }
  $('new').replaceChildren(icon('plus'), h('span', { class: 'new__label', text: t('New event') }));
  $('new').setAttribute('aria-label', t('New event'));
  $('menu-btn').replaceChildren(icon('more'));
  $('menu-btn').setAttribute('aria-label', t('Menu'));
  $('menu-devices').replaceChildren(icon('phone'), h('span', { text: t('Add to iPhone or Mac') }));
  $('menu-logout').replaceChildren(icon('out'), h('span', { text: t('Sign out') }));
}

async function boot() {
  try {
    state.me = await api.me();
  } catch (e) {
    if (e.status === 401) return signInScreen();
    return fatal(e);
  }
  if (state.me.timezone) setTimeZone(state.me.timezone);
  state.anchor = today();
  try {
    state.calendars = (await api.calendars()).calendars || [];
  } catch (e) {
    if (e.status === 401) return signInScreen();
    return fatal(e);
  }
  wireHeader();
  $('bar').hidden = false;
  if (state.me.envLabel) {
    $('env').textContent = state.me.envLabel;
    $('env').hidden = false;
  }
  window.addEventListener('hashchange', show);
  setInterval(tick, 60000);
  show();
}

function fatal(e) {
  const main = $('view');
  main.replaceChildren(h('div', { class: 'ds-alert ds-alert--error', role: 'alert' }, icon('alert'),
    h('p', {}, h('strong', { text: t('Error') + ': ' }), e.message || t('Something went wrong. Try again.'))),
  h('p', {}, h('button', { class: 'ds-btn ds-btn--secondary', type: 'button', onclick: () => location.reload(),
    text: t('Try again') })));
}

// --- signed out ----------------------------------------------------------------------------------------------------
function signInScreen() {
  $('bar').hidden = true;
  const params = new URLSearchParams(location.search);
  const msgs = {
    failed: 'The sign-in did not work. Try again.',
    expired: 'The sign-in took too long. Try again.',
    unavailable: 'The sign-in service does not answer right now. Try again in a few minutes.',
    'not-allowed': 'This account cannot use this calendar.',
  };
  const why = msgs[params.get('login')];
  const next = location.pathname === '/' ? '/' + location.hash : location.pathname + location.hash;
  const main = $('view');
  main.className = 'signin';
  main.replaceChildren(h('div', { class: 'signin__card ds-card' },
    h('img', { class: 'ds-mark', src: '/ds/assets/mark.svg', alt: '', width: 48, height: 48 }),
    h('h1', { text: t('Calendar') }),
    h('p', { class: 'ds-muted', text: t('Your calendar, the same as on the phone and the Mac.') }),
    why ? h('div', { class: 'ds-alert ds-alert--warning', role: 'alert' }, icon('alert'), h('p', { text: t(why) })) : null,
    h('a', { class: 'ds-btn ds-btn--primary ds-btn--block', href: '/auth/login?' + new URLSearchParams({ next }),
      text: t('Sign in with raoulrondinella.dev') })));
}

// --- header --------------------------------------------------------------------------------------------------------
function wireHeader() {
  $('today').addEventListener('click', () => go(state.view, today()));
  $('prev').addEventListener('click', () => go(state.view, step(-1)));
  $('next').addEventListener('click', () => go(state.view, step(1)));
  for (const b of $('views').querySelectorAll('[data-view]')) {
    b.addEventListener('click', () => go(b.dataset.view, state.anchor));
  }
  $('new').addEventListener('click', () => openEditor(null, defaultSlot()));
  const menu = $('menu');
  const btn = $('menu-btn');
  const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector('button').focus();
  });
  document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) close(); });
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { close(); btn.focus(); } });
  $('menu-devices').addEventListener('click', () => { close(); openDevices(); });
  $('menu-logout').addEventListener('click', async () => {
    close();
    try {
      const r = await api.logout();
      location.assign((r && r.redirect) || '/');
    } catch {
      location.assign('/');
    }
  });
  document.addEventListener('keydown', shortcuts);
}

function shortcuts(e) {
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  const tag = (e.target && e.target.tagName) || '';
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (e.target && e.target.isContentEditable)) return;
  const k = e.key.toLowerCase();
  if (k === 't') go(state.view, today());
  else if (k === 'm') go('month', state.anchor);
  else if (k === 'w') go('week', state.anchor);
  else if (k === 'd') go('day', state.anchor);
  else if (k === 'n') openEditor(null, defaultSlot());
  else return;
  e.preventDefault();
}

function step(n) {
  if (state.view === 'month') return addMonths(state.anchor, n);
  return addDays(state.anchor, state.view === 'week' ? 7 * n : n);
}

function go(view, day) {
  const want = `#/${view}/${day}`;
  if (location.hash === want) show(); else location.hash = want;
}

function parseHash() {
  const m = /^#\/(month|week|day)\/(\d{4}-\d{2}-\d{2})$/.exec(location.hash);
  if (m && isDay(m[2])) return { view: m[1], day: m[2] };
  return { view: narrow.matches ? 'day' : 'month', day: today() };
}

function rangeFor(view, day) {
  if (view === 'month') {
    const from = startOfWeek(startOfMonth(day));
    const last = addDays(addMonths(day, 1), -1);
    return [from, addDays(startOfWeek(last), 7)];
  }
  const from = startOfWeek(day);
  return [from, addDays(from, 7)];
}

function periodTitle(view, day) {
  if (view === 'month') return cap(fmtDay(day, LOCALE, { month: 'long', year: 'numeric' }));
  if (view === 'day') return cap(fmtDay(day, LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  const from = startOfWeek(day);
  const to = addDays(from, 6);
  const f = new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const noon = (s) => new Date(Date.parse(s + 'T12:00:00Z'));
  return typeof f.formatRange === 'function' ? f.formatRange(noon(from), noon(to)) : `${f.format(noon(from))} - ${f.format(noon(to))}`;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function updateHeader() {
  $('period').textContent = periodTitle(state.view, state.anchor);
  for (const b of $('views').querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === state.view));
  document.title = `${$('period').textContent} - ${t('Calendar')}`;
}

function rangeContains(view, anchor, day) {
  if (view === 'day') return anchor === day;
  if (view === 'month') return sameMonth(anchor, day);
  return startOfWeek(anchor) === startOfWeek(day);
}

// --- loading and drawing -------------------------------------------------------------------------------------------
async function show() {
  const { view, day } = parseHash();
  state.view = view;
  state.anchor = day;
  updateHeader();
  const [from, to] = rangeFor(view, day);
  await load(from, to);
  draw();
}

async function load(from, to) {
  const main = $('view');
  const key = `${from}/${to}`;
  main.setAttribute('aria-busy', 'true');
  if (state.loaded !== key || !main.querySelector('.cal')) {
    // keep what is there while the next period arrives; a visible wait only when there is nothing yet
    if (!main.querySelector('.cal')) {
      main.replaceChildren(h('div', { class: 'loading', role: 'status' }, h('span', { class: 'ds-spinner', 'aria-hidden': 'true' }),
        ' ', t('Loading...')));
    } else {
      main.classList.add('is-loading');
    }
  }
  try {
    const res = await api.events(from, to);
    state.events = (res && res.events) || [];
    state.loaded = key;
    state.error = null;
  } catch (e) {
    if (e.status === 401) return signInScreen();
    state.events = [];
    state.loaded = '';
    state.error = e;
  } finally {
    main.removeAttribute('aria-busy');
    main.classList.remove('is-loading');
  }
}

async function reload() {
  const [from, to] = rangeFor(state.view, state.anchor);
  state.loaded = '';
  await load(from, to);
  draw();
}

function draw() {
  if ($('bar').hidden) return; // signed out meanwhile
  const main = $('view');
  main.className = '';
  const top = [];
  if (state.banner) {
    const b = state.banner;
    top.push(h('div', { class: `ds-alert ds-alert--${b.kind} banner`, role: b.kind === 'error' ? 'alert' : 'status' },
      icon(b.kind === 'info' ? 'info' : 'alert'), h('p', {}, h('strong', { text: t(b.kind === 'error' ? 'Error' : 'Changed') + ': ' }), b.text),
      h('button', { class: 'icon-btn banner__close', type: 'button', 'aria-label': t('Close'), onclick: () => { state.banner = null; draw(); } },
        icon('close'))));
  }
  if (state.error) {
    top.push(h('div', { class: 'ds-alert ds-alert--error', role: 'alert' }, icon('alert'),
      h('p', {}, h('strong', { text: t('Error') + ': ' }), state.error.message || t('Something went wrong. Try again.'),
        ' ', h('button', { class: 'ds-btn ds-btn--secondary retry', type: 'button', onclick: reload, text: t('Try again') }))));
    main.replaceChildren(...top);
    return;
  }
  const body = state.view === 'month' ? monthView() : state.view === 'week' ? timeView(weekDays()) : dayView();
  main.replaceChildren(...top, body);
  scrollToMorning();
}

function weekDays() {
  const from = startOfWeek(state.anchor);
  return Array.from({ length: 7 }, (_, i) => addDays(from, i));
}

// events split per day: { ev, day, s, e } (minutes; all-day events s = e = null)
function segmentsByDay() {
  const map = new Map();
  const add = (day, seg) => { if (!map.has(day)) map.set(day, []); map.get(day).push(seg); };
  for (const ev of state.events) {
    if (ev.allDay) {
      const end = isDay(ev.end) && ev.end > ev.start ? ev.end : addDays(ev.start, 1);
      const n = Math.min(diffDays(ev.start, end), 400);
      for (let i = 0; i < n; i++) add(addDays(ev.start, i), { ev, allDay: true, first: i === 0 });
      continue;
    }
    const s = wall(ev.start);
    const e = wall(ev.end && Date.parse(ev.end) > Date.parse(ev.start) ? ev.end : ev.start);
    const n = Math.min(diffDays(s.day, e.day), 400);
    for (let i = 0; i <= n; i++) {
      const day = addDays(s.day, i);
      const a = i === 0 ? s.min : 0;
      const b = i === n ? e.min : 1440;
      if (b > a || (n === 0 && a === b)) add(day, { ev, allDay: false, s: a, e: Math.max(b, a), first: i === 0 });
    }
  }
  for (const list of map.values()) {
    list.sort((x, y) => (x.allDay === y.allDay ? 0 : x.allDay ? -1 : 1) || (x.s ?? 0) - (y.s ?? 0) || x.ev.title.localeCompare(y.ev.title));
  }
  return map;
}

function calendarOf(ev) {
  return state.calendars.find((c) => c.id === ev.calendar);
}

// the shared calendar (every person of the family reads and writes it) says so wherever a calendar is picked
function calendarName(c) {
  return c.shared ? t('{name} (shared with the family)', { name: c.name }) : c.name;
}

function marker(ev) {
  if (state.calendars.length < 2) return null;
  const c = calendarOf(ev);
  return h('span', { class: 'marker', 'aria-hidden': 'true', style: c && /^#[0-9a-f]{6}$/i.test(c.color || '') ? { '--marker': c.color } : null });
}

function describe(ev) {
  const bits = [ev.title || t('Event')];
  if (ev.allDay) bits.push(t('All day'));
  else {
    const s = wall(ev.start);
    const e = wall(ev.end);
    const sameDay = s.day === e.day;
    bits.push(sameDay ? t('from {a} to {b}', { a: hhmm(s.min), b: hhmm(e.min) })
      : `${fmtDay(s.day, LOCALE, { day: 'numeric', month: 'short' })} ${hhmm(s.min)} - ${fmtDay(e.day, LOCALE, { day: 'numeric', month: 'short' })} ${hhmm(e.min)}`);
  }
  if (ev.location) bits.push(t('at {place}', { place: ev.location }));
  if (ev.recurring) bits.push(t('repeating'));
  if (state.calendars.length > 1 && calendarOf(ev)) bits.push(calendarOf(ev).name);
  return bits.join(', ');
}

// Buttons whose visible text is short (a day number, a time and a title): the full name for screen readers is
// hidden text inside the button, not an aria-label, so the visible text is never at odds with the name.
function srOnly(text) {
  return h('span', { class: 'ds-sr-only', text });
}

function dayLabel(day) {
  return fmtDay(day, LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
}

// --- month ---------------------------------------------------------------------------------------------------------
function monthView() {
  const [from, to] = rangeFor('month', state.anchor);
  const segs = segmentsByDay();
  const now = today();
  const head = h('tr', {}, Array.from({ length: 7 }, (_, i) => {
    const d = addDays(from, i);
    return h('th', { scope: 'col', abbr: fmtDay(d, LOCALE, { weekday: 'long' }) },
      h('span', { 'aria-hidden': 'true', text: fmtDay(d, LOCALE, { weekday: narrow.matches ? 'narrow' : 'short' }) }),
      h('span', { class: 'ds-sr-only', text: fmtDay(d, LOCALE, { weekday: 'long' }) }));
  }));
  const rows = [];
  for (let w = from; w < to; w = addDays(w, 7)) {
    rows.push(h('tr', {}, Array.from({ length: 7 }, (_, i) => {
      const day = addDays(w, i);
      const list = segs.get(day) || [];
      const max = 3;
      const shown = list.slice(0, list.length > max ? max - 1 : max);
      const more = list.length - shown.length;
      const count = list.length === 1 ? t('1 event') : list.length ? t('{n} events', { n: list.length }) : t('No events');
      return h('td', { class: `cell${sameMonth(day, state.anchor) ? '' : ' cell--out'}${day === now ? ' cell--today' : ''}` },
        h('button', { class: 'cell__day', type: 'button', 'aria-current': day === now ? 'date' : null, onclick: () => go('day', day) },
        h('span', { class: 'cell__num ds-mono', 'aria-hidden': 'true', text: String(Number(day.slice(8))) }),
        srOnly(`${t('Open {day}', { day: dayLabel(day) })}, ${count}`),
        list.length ? h('span', { class: 'cell__count ds-mono', 'aria-hidden': 'true', text: String(list.length) }) : null),
        list.length ? h('ul', { class: 'chips', 'aria-label': t('Events of {day}', { day: dayLabel(day) }) },
          shown.map((g) => h('li', {}, chip(g))),
          more > 0 ? h('li', {}, h('button', { class: 'chip chip--more', type: 'button', onclick: () => go('day', day),
            text: t('{n} more', { n: more }) })) : null) : null);
    })));
  }
  return h('div', { class: 'cal cal--month' },
    h('table', { class: 'month' }, h('caption', { class: 'ds-sr-only', text: periodTitle('month', state.anchor) }),
      h('thead', {}, head), h('tbody', {}, rows)));
}

function chip(g) {
  const ev = g.ev;
  return h('button', { class: `chip${g.allDay ? ' chip--allday' : ''}`, type: 'button', onclick: () => openEditor(ev) },
  marker(ev),
  !g.allDay && g.first ? h('span', { class: 'chip__time ds-mono', 'aria-hidden': 'true', text: hhmm(g.s) }) : null,
  ev.recurring ? icon('repeat', 'chip__icon') : null,
  h('span', { class: 'chip__title', 'aria-hidden': 'true', text: ev.title || t('Event') }),
  srOnly(describe(ev)));
}

// --- week and day --------------------------------------------------------------------------------------------------
function dayView() {
  const days = weekDays();
  const segs = segmentsByDay();
  const now = today();
  const strip = h('div', { class: 'strip', role: 'group', 'aria-label': t('Days of the week') }, days.map((d) => {
    const has = (segs.get(d) || []).length > 0;
    return h('button', { class: `strip__day${d === now ? ' strip__day--today' : ''}`, type: 'button',
      'aria-pressed': String(d === state.anchor), 'aria-current': d === now ? 'date' : null,
      onclick: () => go('day', d) },
    h('span', { class: 'strip__wd', 'aria-hidden': 'true', text: fmtDay(d, LOCALE, { weekday: 'narrow' }) }),
    h('span', { class: 'strip__num ds-mono', 'aria-hidden': 'true', text: String(Number(d.slice(8))) }),
    h('span', { class: `strip__dot${has ? '' : ' strip__dot--none'}`, 'aria-hidden': 'true' }),
    srOnly(dayLabel(d) + (has ? `, ${t('has events')}` : '')));
  }));
  const grid = timeView([state.anchor]);
  const empty = (segs.get(state.anchor) || []).length === 0
    ? h('p', { class: 'day-empty ds-muted', text: t('Nothing on this day.') }) : null;
  return h('div', { class: 'cal cal--day' }, strip, empty, grid);
}

function timeView(days) {
  const segs = segmentsByDay();
  const now = today();
  const single = days.length === 1;
  const head = single ? null : h('div', { class: 'tg__head' }, h('div', { class: 'tg__gutter' }), days.map((d) =>
    h('button', { class: `tg__dayhead${d === now ? ' is-today' : ''}`, type: 'button', 'aria-current': d === now ? 'date' : null,
      onclick: () => go('day', d) },
    h('span', { class: 'tg__wd', 'aria-hidden': 'true', text: fmtDay(d, LOCALE, { weekday: narrow.matches ? 'narrow' : 'short' }) }),
    h('span', { class: 'tg__num ds-mono', 'aria-hidden': 'true', text: String(Number(d.slice(8))) }),
    srOnly(t('Open {day}', { day: dayLabel(d) })))));
  const allday = days.map((d) => (segs.get(d) || []).filter((g) => g.allDay));
  const alldayRow = allday.some((l) => l.length) ? h('div', { class: 'tg__allday' },
    h('div', { class: 'tg__gutter tg__label', text: t('All day') }),
    allday.map((list, i) => h('ul', { class: 'tg__allcell', 'aria-label': `${t('All day')}, ${dayLabel(days[i])}` },
      list.map((g) => h('li', {}, chip(g)))))) : null;
  const hours = h('div', { class: 'tg__hours', 'aria-hidden': 'true' },
    Array.from({ length: 23 }, (_, i) => h('span', { class: 'tg__hour ds-mono', style: { top: `${(i + 1) * HOUR}px` }, text: hhmm((i + 1) * 60) })));
  const cols = days.map((d) => column(d, (segs.get(d) || []).filter((g) => !g.allDay), d === now));
  const scroller = h('div', { class: 'tg__scroll', role: 'region', tabindex: '0', 'aria-label': t('Hours of {day}', { day: single ? dayLabel(days[0]) : periodTitle('week', days[0]) }) },
    h('div', { class: 'tg__body', style: { height: `${24 * HOUR}px` } }, hours, cols));
  return h('div', { class: `tg${single ? ' tg--single' : ''}`, style: { '--days': days.length } }, head, alldayRow, scroller);
}

function column(day, segs, isToday) {
  layout(segs);
  const col = h('ul', { class: 'tg__col', 'aria-label': t('Events of {day}', { day: dayLabel(day) }), 'data-day': day },
    segs.map((g) => {
      const ev = g.ev;
      const height = Math.max(((g.e - g.s) / 60) * HOUR - 2, 24);
      return h('li', { class: 'ev-wrap', style: { top: `${(g.s / 60) * HOUR}px`, height: `${height}px`,
        left: `calc(${(g.lane / g.n) * 100}% + 2px)`, width: `calc(${100 / g.n}% - 4px)` } },
      h('button', { class: `ev${height < 40 ? ' ev--short' : ''}`, type: 'button', onclick: () => openEditor(ev) },
        marker(ev),
        h('span', { class: 'ev__title', 'aria-hidden': 'true' }, ev.recurring ? icon('repeat', 'ev__icon') : null, ev.title || t('Event')),
        h('span', { class: 'ev__time ds-mono', 'aria-hidden': 'true', text: `${hhmm(g.s)}-${hhmm(g.e % 1440)}` }),
        ev.location && height >= 60 ? h('span', { class: 'ev__place', 'aria-hidden': 'true', text: ev.location }) : null,
        srOnly(describe(ev))));
    }));
  if (isToday) col.append(h('li', { class: 'now', 'aria-hidden': 'true', style: { top: `${(nowMin() / 60) * HOUR}px` } }));
  // a click on an empty part of the day (pointer only: the keyboard has "New event") starts an event at that half hour
  col.addEventListener('click', (e) => {
    if (e.target !== col) return;
    const min = Math.max(0, Math.min(1410, Math.floor(e.offsetY / (HOUR / 2)) * 30));
    openEditor(null, { day, min });
  });
  return col;
}

// overlapping events side by side: lanes inside each group of events that overlap
function layout(segs) {
  segs.sort((a, b) => a.s - b.s || b.e - a.e);
  let group = [];
  let groupEnd = -1;
  const flush = () => {
    const n = group.reduce((m, g) => Math.max(m, g.lane + 1), 1);
    for (const g of group) g.n = n;
    group = [];
  };
  for (const g of segs) {
    const end = Math.max(g.e, g.s + 30);
    if (group.length && g.s >= groupEnd) { flush(); groupEnd = -1; }
    const used = new Set(group.filter((x) => Math.max(x.e, x.s + 30) > g.s).map((x) => x.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    g.lane = lane;
    group.push(g);
    groupEnd = Math.max(groupEnd, end);
  }
  if (group.length) flush();
}

function scrollToMorning() {
  const sc = document.querySelector('.tg__scroll');
  if (!sc) return;
  const key = `${state.view}/${state.anchor}`;
  if (state.scrolled === key) return;
  state.scrolled = key;
  const firsts = state.events.filter((e) => !e.allDay).map((e) => wall(e.start)).filter((w) => w.day === state.anchor).map((w) => w.min);
  const from = Math.min(7 * 60, ...(state.view === 'day' ? firsts : []));
  sc.scrollTop = Math.max(0, (from / 60 - 0.5) * HOUR);
}

function tick() {
  const line = document.querySelector('.now');
  if (line) line.style.top = `${(nowMin() / 60) * HOUR}px`;
}

function defaultSlot() {
  const now = today();
  const day = state.view === 'day' || !rangeContains(state.view, state.anchor, now) ? state.anchor : now;
  const min = day === now ? Math.min(23 * 60, (Math.floor(nowMin() / 60) + 1) * 60) : 9 * 60;
  return { day, min };
}

// --- the event dialog ----------------------------------------------------------------------------------------------
function field(id, label, input, extra) {
  return h('div', { class: 'ds-field', id: `${id}-field` }, h('label', { for: id, text: label }), input,
    h('p', { class: 'ds-field__error', id: `${id}-error`, hidden: true }), extra || null);
}

function openEditor(ev, slot) {
  const dlg = $('editor');
  const isNew = !ev;
  const rec = !!(ev && ev.recurring);
  let allDay = false;
  let sd; let st; let ed; let et;
  if (ev && ev.allDay) {
    allDay = true;
    sd = ev.start;
    ed = isDay(ev.end) && ev.end > ev.start ? addDays(ev.end, -1) : ev.start;
    st = '09:00'; et = '10:00';
  } else if (ev) {
    const s = wall(ev.start);
    const e = wall(ev.end);
    sd = s.day; st = hhmm(s.min); ed = e.day; et = hhmm(e.min);
  } else {
    sd = slot.day; st = hhmm(slot.min);
    const end = slot.min + 60;
    ed = end >= 1440 ? addDays(sd, 1) : sd;
    et = hhmm(end % 1440);
  }
  const title = h('input', { class: 'ds-input', id: 'f-title', name: 'title', maxlength: 200, required: true, autocomplete: 'off', value: ev ? ev.title : '' });
  const allDayBox = h('input', { type: 'checkbox', id: 'f-allday', name: 'allDay', checked: allDay, disabled: rec });
  const sdI = h('input', { class: 'ds-input ds-mono', type: 'date', id: 'f-sd', name: 'startDate', required: true, value: sd, disabled: rec });
  const stI = h('input', { class: 'ds-input ds-mono', type: 'time', id: 'f-st', name: 'startTime', step: 300, value: st, disabled: rec });
  const edI = h('input', { class: 'ds-input ds-mono', type: 'date', id: 'f-ed', name: 'endDate', required: true, value: ed, disabled: rec });
  const etI = h('input', { class: 'ds-input ds-mono', type: 'time', id: 'f-et', name: 'endTime', step: 300, value: et, disabled: rec });
  const loc = h('input', { class: 'ds-input', id: 'f-loc', name: 'location', maxlength: 200, autocomplete: 'off', value: ev ? ev.location || '' : '' });
  const notes = h('textarea', { class: 'ds-input notes', id: 'f-notes', name: 'notes', maxlength: 4000, rows: 3 });
  notes.value = ev ? ev.notes || '' : '';
  const cals = state.calendars.length ? state.calendars : [{ id: 'personal', name: 'Personal', default: true }];
  const calSel = h('select', { class: 'ds-input', id: 'f-cal', name: 'calendar', disabled: !isNew },
    cals.map((c) => h('option', { value: c.id, selected: ev ? c.id === ev.calendar : c.default, text: calendarName(c) })));
  const status = h('div', { class: 'form__status', role: 'status' });
  const save = h('button', { class: 'ds-btn ds-btn--primary', type: 'submit', text: t('Save') });
  const cancel = h('button', { class: 'ds-btn ds-btn--secondary', type: 'button', text: t('Cancel'), onclick: () => dlg.close() });
  const del = isNew ? null : h('button', { class: 'ds-btn ds-btn--ghost danger', type: 'button' }, icon('trash'), h('span', { text: t('Delete') }));
  const footer = h('div', { class: 'form__actions' }, del, h('span', { class: 'bar__spacer' }), cancel, save);
  const timeRow = (d, tm) => h('div', { class: 'when__row' }, d, tm);
  const syncAllDay = () => {
    for (const el of [stI, etI]) el.closest('.ds-field').hidden = allDayBox.checked;
  };
  const form = h('form', { class: 'form', novalidate: true },
    h('div', { class: 'sheet__head' }, h('h2', { id: 'editor-title', text: isNew ? t('New event') : t('Edit event') }),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('Close'), onclick: () => dlg.close() }, icon('close'))),
    rec ? h('div', { class: 'ds-alert ds-alert--info' }, icon('repeat'), h('p', { text: t('A repeating event: change its times on the phone or the Mac; here only title, place and notes.') })) : null,
    field('f-title', t('Title'), title),
    h('label', { class: 'switch', for: 'f-allday' }, allDayBox, h('span', { text: t('All day') })),
    h('fieldset', { class: 'when' }, h('legend', { text: t('Starts') }), timeRow(field('f-sd', t('Start date'), sdI), field('f-st', t('Start time'), stI))),
    h('fieldset', { class: 'when' }, h('legend', { text: t('Ends') }), timeRow(field('f-ed', t('End date'), edI), field('f-et', t('End time'), etI))),
    field('f-loc', t('Place'), loc),
    field('f-notes', t('Notes'), notes),
    cals.length > 1 ? field('f-cal', t('Calendar'), calSel) : null,
    status, footer);
  syncAllDay();
  allDayBox.addEventListener('change', syncAllDay);
  // moving the start keeps the length of the event
  let lastStart = `${sd}T${st}`;
  const keepLength = () => {
    if (!sdI.value || !stI.value || !edI.value || !etI.value) return;
    const old = toMin(lastStart);
    const len = toMin(`${edI.value}T${etI.value}`) - old;
    const now = toMin(`${sdI.value}T${stI.value}`);
    if (len >= 0) {
      const end = now + len;
      edI.value = addDays(sdI.value, Math.floor(end / 1440) - Math.floor(now / 1440));
      etI.value = hhmm(((end % 1440) + 1440) % 1440);
    }
    lastStart = `${sdI.value}T${stI.value}`;
  };
  sdI.addEventListener('change', keepLength);
  stI.addEventListener('change', keepLength);

  const setError = (id, text) => {
    const input = $(id);
    const err = $(`${id}-error`);
    if (!input || !err) return;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', `${id}-error`);
    err.replaceChildren(icon('alert'), h('span', { text }));
    err.hidden = false;
  };
  const clearErrors = () => {
    for (const el of form.querySelectorAll('[aria-invalid]')) { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
    for (const el of form.querySelectorAll('.ds-field__error')) el.hidden = true;
    status.replaceChildren();
  };
  const busy = (on, label) => {
    for (const b of footer.querySelectorAll('button')) b.disabled = on;
    save.setAttribute('aria-busy', String(on));
    status.replaceChildren(...(on ? [h('span', { class: 'ds-spinner', 'aria-hidden': 'true' }), ' ', label] : []));
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors();
    const body = {
      calendar: calSel.value,
      title: title.value.trim(),
      allDay: allDayBox.checked,
      location: loc.value.trim(),
      notes: notes.value.trim(),
    };
    if (!body.title) return setError('f-title', t('Write a title.')), title.focus();
    if (!isDay(sdI.value)) return setError('f-sd', t('Check this value.')), sdI.focus();
    if (!isDay(edI.value)) return setError('f-ed', t('Check this value.')), edI.focus();
    if (body.allDay) {
      if (edI.value < sdI.value) return setError('f-ed', t('The end must come after the start.')), edI.focus();
      body.start = sdI.value;
      body.end = addDays(edI.value, 1);
    } else {
      if (!/^\d{2}:\d{2}$/.test(stI.value)) return setError('f-st', t('Check this value.')), stI.focus();
      if (!/^\d{2}:\d{2}$/.test(etI.value)) return setError('f-et', t('Check this value.')), etI.focus();
      body.start = `${sdI.value}T${stI.value}`;
      body.end = `${edI.value}T${etI.value}`;
      if (body.end <= body.start) return setError('f-et', t('The end must come after the start.')), etI.focus();
    }
    if (ev) body.etag = ev.etag;
    busy(true, t('Saving...'));
    try {
      if (isNew) await api.create(body); else await api.update(ev, body);
    } catch (err) {
      busy(false);
      return failed(err, dlg, (f) => {
        const map = { title: 'f-title', start: 'f-sd', end: 'f-ed', calendar: 'f-cal', location: 'f-loc', notes: 'f-notes' };
        setError(map[f] || 'f-title', err.message || t('Check this value.'));
      }, status);
    }
    dlg.close();
    state.banner = null;
    await goToSaved(body);
    announce(t('Event saved.'));
  });

  if (del) {
    del.addEventListener('click', () => {
      const keep = h('button', { class: 'ds-btn ds-btn--secondary', type: 'button', text: t('Keep it') });
      const yes = h('button', { class: 'ds-btn ds-btn--primary', type: 'button' }, icon('trash'), h('span', { text: t('Delete') }));
      const ask = h('div', { class: 'confirm', role: 'group', 'aria-labelledby': 'confirm-text' },
        h('p', { id: 'confirm-text', class: 'confirm__text', text: rec ? t('Delete every occurrence of this repeating event?') : t('Delete this event?') }),
        h('div', { class: 'form__actions' }, h('span', { class: 'bar__spacer' }), keep, yes));
      footer.hidden = true;
      form.append(ask);
      keep.focus();
      keep.addEventListener('click', () => { ask.remove(); footer.hidden = false; del.focus(); });
      yes.addEventListener('click', async () => {
        keep.disabled = true; yes.disabled = true;
        status.replaceChildren(h('span', { class: 'ds-spinner', 'aria-hidden': 'true' }), ' ', t('Deleting...'));
        try {
          await api.remove(ev);
        } catch (err) {
          ask.remove(); footer.hidden = false; status.replaceChildren();
          return failed(err, dlg, null, status);
        }
        dlg.close();
        await reload();
        announce(t('Event deleted.'));
      });
    });
  }

  dlg.replaceChildren(form);
  dlg.setAttribute('aria-labelledby', 'editor-title');
  dlg.showModal();
  title.focus();
}

const toMin = (s) => diffDays('2000-01-01', s.slice(0, 10)) * 1440 + minOf(s.slice(11, 16));

async function goToSaved(body) {
  const day = body.start.slice(0, 10);
  if (!rangeContains(state.view, state.anchor, day)) {
    go(state.view, day);
    return;
  }
  await reload();
}

async function failed(err, dlg, onField, status) {
  if (err.status === 401) { dlg.close(); return signInScreen(); }
  if (err.status === 409 || err.status === 404) {
    dlg.close();
    state.banner = { kind: 'warning', text: err.status === 409
      ? t('This event was changed somewhere else in the meantime: here is the latest version.')
      : t('This event is no longer there: it was deleted somewhere else.') };
    await reload();
    announce(state.banner.text, true);
    return;
  }
  if (err.status === 400 && onField && err.field) return onField(err.field);
  status.replaceChildren(h('div', { class: 'ds-alert ds-alert--error', role: 'alert' }, icon('alert'),
    h('p', { text: err.message || t('Something went wrong. Try again.') })));
}

// --- devices -------------------------------------------------------------------------------------------------------
function openDevices() {
  const dlg = $('devices');
  const url = state.me.davUrl || `${location.origin}/dav/`;
  let host = '';
  try { host = new URL(url).host; } catch { host = location.host; }
  const step = (text) => h('li', { text });
  const shared = state.calendars.find((c) => c.shared);
  dlg.replaceChildren(h('div', { class: 'form' },
    h('div', { class: 'sheet__head' }, h('h2', { id: 'devices-title', text: t('Add the calendar to iPhone or Mac') }),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('Close'), onclick: () => dlg.close() }, icon('close'))),
    h('p', { text: t('The phone and the Mac sync with the same calendar through CalDAV. Each device has its own password, made only for the calendar: you get it as a QR code from the house tools, never on this page.') }),
    shared ? h('p', { text: t('{name} is shared: everyone in the family sees it and can change it, also on their phones. Your other calendars are only yours.', { name: shared.name }) }) : null,
    h('dl', { class: 'facts' },
      h('dt', { text: t('Server') }), h('dd', {}, h('code', { text: host })),
      h('dt', { text: t('User name') }), h('dd', {}, h('code', { text: state.me.davUser || state.me.user || '' })),
      h('dt', { text: t('Password') }), h('dd', { text: t('the password of this device (from its QR code)') })),
    h('h3', { text: t('iPhone') }),
    h('ol', { class: 'steps' }, step(t('Open Settings, then Apps, then Calendar.')),
      step(t('Tap Calendar Accounts, then Add Account, then Other, then Add CalDAV Account.')),
      step(t('Server: {host}. User name and password as above. Tap Next.', { host }))),
    h('h3', { text: t('Mac') }),
    h('ol', { class: 'steps' }, step(t('Open Calendar, then Settings, then Accounts.')),
      step(t('Click +, choose Other CalDAV Account, account type Manual.')),
      step(t('User name and password as above, server address {host}. Click Sign In.', { host }))),
    h('div', { class: 'form__actions' }, h('span', { class: 'bar__spacer' }),
      h('button', { class: 'ds-btn ds-btn--primary', type: 'button', text: t('Done'), onclick: () => dlg.close() }))));
  dlg.setAttribute('aria-labelledby', 'devices-title');
  dlg.showModal();
}
