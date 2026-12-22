import { expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// calendar dates of Europe/Rome, the zone of the fake backend (and of the real one)
export function romeDay(offset = 0) {
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());
  return addDays(d, offset);
}
export function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export async function reset(request) {
  expect((await request.post('/_e2e/reset')).ok()).toBeTruthy();
}

export async function signIn(page, hash = '') {
  await page.goto('/' + hash);
  await page.getByRole('link', { name: /raoulrondinella\.dev/ }).click();
  await expect(page.locator('#bar')).toBeVisible();
  await expect(page.locator('#period')).not.toBeEmpty();
}

export const isPhone = (testInfo) => testInfo.project.name.startsWith('iphone');

// nothing wider than the screen: no sideways scrolling on a phone
export async function noSideScroll(page) {
  const { sw, cw, wide } = await page.evaluate(() => {
    const cw = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().right > cw + 1
      && !el.closest('dialog:not([open])'))
      .slice(0, 5).map((el) => `${el.tagName}.${el.className?.baseVal ?? el.className} ${Math.round(el.getBoundingClientRect().right)}`);
    return { sw: document.documentElement.scrollWidth, cw, wide };
  });
  expect(sw, `page wider than the screen: ${wide.join(', ')}`).toBeLessThanOrEqual(cw);
}

// the controls of the bars and dialogs are big enough for a thumb (the design system asks 44 px)
export async function bigTargets(page, min = 44) {
  const small = await page.evaluate((m) => [...document.querySelectorAll('.bar button, .bar a, dialog[open] button, .strip button, main.signin a')]
    .filter((el) => el.offsetParent !== null || el.closest('dialog[open]'))
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 0 && (r.height < m - 0.5 || r.width < m - 0.5))
    .map(({ el, r }) => `${el.tagName}.${el.className} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`), min);
  expect(small, 'tap targets smaller than 44 px').toEqual([]);
}

// switch light/dark and wait until the page has really repainted (body colour of the design-system tokens), without
// transitions: axe must not measure colours halfway
async function settle(page, scheme) {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  const bg = scheme === 'dark' ? 'rgb(14, 14, 18)' : 'rgb(243, 243, 246)';
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(bg);
  // an open dialog (top layer) must have repainted too
  const surface = scheme === 'dark' ? 'rgb(23, 23, 29)' : 'rgb(255, 255, 255)';
  await expect.poll(() => page.evaluate((want) => {
    const d = document.querySelector('dialog[open]');
    return !d || getComputedStyle(d).backgroundColor === want;
  }, surface)).toBe(true);
  // and the text: the heading on top (dialog first) has the text colour of the scheme
  const text = scheme === 'dark' ? 'rgb(236, 236, 242)' : 'rgb(22, 21, 27)';
  await expect.poll(() => page.evaluate(() => {
    const el = document.querySelector('dialog[open] h2') || document.querySelector('h1:not([hidden])');
    return el ? getComputedStyle(el).color : null;
  })).toBe(text);
  await page.waitForTimeout(50);
}

export async function axe(page, label) {
  for (const scheme of ['light', 'dark']) {
    await settle(page, scheme);
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    const bad = res.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')}${v.id === 'color-contrast' ? ` (${n.any[0]?.message})` : ''}`).join(' | ')}`);
    expect(bad, `axe ${label} (${scheme})`).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: null, reducedMotion: 'reduce' });
}

export async function stored(request) {
  return (await (await request.get('/_e2e/events')).json()).events;
}
