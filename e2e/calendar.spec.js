import { test, expect } from '@playwright/test';
import { addDays, axe, bigTargets, isPhone, noSideScroll, reset, romeDay, signIn, stored } from './helpers.js';

test.beforeEach(async ({ request }) => { await reset(request); });

const T = () => romeDay(0);

test('sign-in screen: one button, nothing else', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Calendar' })).toBeVisible();
  const link = page.getByRole('link', { name: 'Sign in with raoulrondinella.dev' });
  await expect(link).toHaveAttribute('href', /^\/auth\/login\?next=/);
  await expect(page.locator('#bar')).toBeHidden();
  await noSideScroll(page);
  await bigTargets(page);
  await axe(page, 'sign-in');
});

test('an account that may not use the calendar is told so', async ({ page, request }) => {
  await request.post('/_e2e/deny');
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in with raoulrondinella.dev' }).click();
  await expect(page.getByRole('alert')).toHaveText('This account cannot use this calendar.');
  await expect(page.getByRole('link', { name: 'Sign in with raoulrondinella.dev' })).toBeVisible();
});

test('after the sign-in the page comes back where it was', async ({ page }) => {
  const day = addDays(T(), 1);
  await signIn(page, `#/day/${day}`);
  await expect(page).toHaveURL(new RegExp(`#/day/${day}$`));
  await expect(page.getByRole('button', { name: /^Dinner with friends, from 20:00 to 22:00, at Trattoria Esempio/ })).toBeVisible();
});

test('month: today with its events, other days open the day', async ({ page }, info) => {
  await signIn(page, `#/month/${T()}`);
  await expect(page.locator('#period')).toHaveText(/\d{4}/);
  await expect(page.getByRole('button', { name: 'Month', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const todayCell = page.locator('td.cell--today .cell__day');
  await expect(todayCell).toHaveAttribute('aria-current', 'date');
  await expect(todayCell).toHaveAccessibleName(/2 events$/);
  if (isPhone(info)) {
    await expect(page.locator('td.cell--today .cell__count')).toHaveText('2');
  } else {
    await expect(page.getByRole('button', { name: /^Team lunch, from 12:30 to 13:30/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Gym, from 18:00 to 19:00, repeating/ }).first()).toBeVisible();
  }
  await noSideScroll(page);
  await bigTargets(page);
  await axe(page, 'month');
  await todayCell.click();
  await expect(page).toHaveURL(new RegExp(`#/day/${T()}$`));
  await expect(page.getByRole('button', { name: 'Day', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('week: timed events in the grid, all-day events on top, now line on today', async ({ page }) => {
  const d = addDays(T(), 2); // the holiday
  await signIn(page, `#/week/${d}`);
  await expect(page.getByRole('list', { name: /^All day, / }).getByRole('button', { name: /^Holiday, All day/ })).toBeVisible();
  await page.goto(`/#/week/${T()}`);
  await expect(page.getByRole('button', { name: /^Team lunch, from 12:30 to 13:30, at Canteen/ })).toBeVisible();
  await expect(page.locator('.tg__col .now')).toHaveCount(1);
  await expect(page.locator('.tg__col')).toHaveCount(7);
  await noSideScroll(page);
  await bigTargets(page);
  await axe(page, 'week');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page).toHaveURL(new RegExp(`#/week/${addDays(T(), 7)}$`));
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page).toHaveURL(new RegExp(`#/week/${T()}$`));
});

test('day: the week strip, the events of the day, empty days say so', async ({ page }) => {
  await signIn(page, `#/day/${T()}`);
  const strip = page.getByRole('group', { name: 'Days of the week' });
  await expect(strip.getByRole('button')).toHaveCount(7);
  await expect(strip.getByRole('button', { pressed: true })).toHaveAttribute('aria-current', 'date');
  await expect(page.getByRole('button', { name: /^Team lunch, from 12:30 to 13:30/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Gym, from 18:00 to 19:00, repeating/ })).toBeVisible();
  await noSideScroll(page);
  await bigTargets(page);
  await axe(page, 'day');
  await page.goto(`/#/day/${addDays(T(), 30)}`);
  await expect(page.getByText('Nothing on this day.')).toBeVisible();
});

test('a phone opens on the day, a computer on the month', async ({ page }, info) => {
  await signIn(page);
  await expect(page.getByRole('button', { name: isPhone(info) ? 'Day' : 'Month', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('create a timed event: it is saved in the calendar time zone and shown on its day', async ({ page, request }) => {
  const d = addDays(T(), 3);
  await signIn(page, `#/day/${T()}`);
  await page.getByRole('button', { name: 'New event' }).click();
  const dlg = page.getByRole('dialog', { name: 'New event' });
  await expect(dlg).toBeVisible();
  await bigTargets(page);
  await axe(page, 'new event');
  await dlg.getByLabel('Title').fill('Dentist');
  await dlg.getByLabel('Start date').fill(d);
  await dlg.getByLabel('Start time').fill('09:00');
  await dlg.getByLabel('End date').fill(d);
  await dlg.getByLabel('End time').fill('10:15');
  await dlg.getByLabel('Place').fill('Via Esempio 1');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`#/day/${d}$`));
  await expect(page.getByRole('button', { name: /^Dentist, from 09:00 to 10:15, at Via Esempio 1/ })).toBeVisible();
  await expect(page.locator('#live')).toHaveText('Event saved.');
  const ev = (await stored(request)).find((e) => e.title === 'Dentist');
  expect(ev.start).toBe(`${d}T09:00:00+01:00`);
  expect(ev.end).toBe(`${d}T10:15:00+01:00`);
  expect(ev.allDay).toBe(false);
});

test('create an all-day event over two days: end inclusive on the page, exclusive in the API', async ({ page, request }) => {
  const d = addDays(T(), 4);
  await signIn(page, `#/week/${d}`);
  await page.getByRole('button', { name: 'New event' }).click();
  const dlg = page.getByRole('dialog', { name: 'New event' });
  await dlg.getByLabel('Title').fill('Conference');
  await dlg.getByLabel('All day').check();
  await expect(dlg.getByLabel('Start time')).toBeHidden();
  await dlg.getByLabel('Start date').fill(d);
  await dlg.getByLabel('End date').fill(addDays(d, 1));
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
  const ev = (await stored(request)).find((e) => e.title === 'Conference');
  expect([ev.allDay, ev.start, ev.end]).toEqual([true, d, addDays(d, 2)]);
  await page.goto(`/#/day/${addDays(d, 1)}`);
  await expect(page.getByRole('button', { name: /^Conference, All day/ })).toBeVisible();
});

test('the dialog says what is wrong, next to the field', async ({ page }) => {
  await signIn(page, `#/day/${T()}`);
  await page.getByRole('button', { name: 'New event' }).click();
  const dlg = page.getByRole('dialog', { name: 'New event' });
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.getByLabel('Title')).toHaveAttribute('aria-invalid', 'true');
  await expect(dlg.getByText('Write a title.')).toBeVisible();
  await dlg.getByLabel('Title').fill('Backwards');
  await dlg.getByLabel('Start time').fill('11:00');
  await dlg.getByLabel('End date').fill(await dlg.getByLabel('Start date').inputValue());
  await dlg.getByLabel('End time').fill('10:00');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.getByText('The end must come after the start.')).toBeVisible();
  await axe(page, 'errors');
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await expect(dlg).toBeHidden();
});

test('edit an event', async ({ page, request }) => {
  const d = addDays(T(), 1);
  await signIn(page, `#/day/${d}`);
  await page.getByRole('button', { name: /^Dinner with friends/ }).click();
  const dlg = page.getByRole('dialog', { name: 'Edit event' });
  await expect(dlg.getByLabel('Title')).toHaveValue('Dinner with friends');
  await expect(dlg.getByLabel('Start time')).toHaveValue('20:00');
  await expect(dlg.getByLabel('Notes')).toHaveValue('Bring the cake');
  await dlg.getByLabel('Title').fill('Dinner at home');
  await dlg.getByLabel('End time').fill('23:00');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByRole('button', { name: /^Dinner at home, from 20:00 to 23:00/ })).toBeVisible();
  expect((await stored(request)).some((e) => e.title === 'Dinner at home' && e.end === `${d}T23:00:00+01:00`)).toBe(true);
});

test('delete asks first, and "Keep it" keeps it', async ({ page, request }) => {
  await signIn(page, `#/day/${T()}`);
  await page.getByRole('button', { name: /^Team lunch/ }).click();
  const dlg = page.getByRole('dialog', { name: 'Edit event' });
  await dlg.getByRole('button', { name: 'Delete' }).click();
  await expect(dlg.getByText('Delete this event?')).toBeVisible();
  await dlg.getByRole('button', { name: 'Keep it' }).click();
  await expect(dlg.getByText('Delete this event?')).toBeHidden();
  await dlg.getByRole('button', { name: 'Delete' }).click();
  await dlg.getByRole('button', { name: 'Delete' }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByRole('button', { name: /^Team lunch/ })).toHaveCount(0);
  await expect(page.locator('#live')).toHaveText('Event deleted.');
  expect((await stored(request)).some((e) => e.title === 'Team lunch')).toBe(false);
});

test('a repeating event: times read only, delete says every occurrence', async ({ page, request }) => {
  await signIn(page, `#/day/${T()}`);
  await page.getByRole('button', { name: /^Gym, from 18:00 to 19:00, repeating/ }).click();
  const dlg = page.getByRole('dialog', { name: 'Edit event' });
  await expect(dlg.getByText(/A repeating event: change its times on the phone or the Mac/)).toBeVisible();
  await expect(dlg.getByLabel('Start time')).toBeDisabled();
  await expect(dlg.getByLabel('End date')).toBeDisabled();
  await expect(dlg.getByLabel('All day')).toBeDisabled();
  await axe(page, 'repeating');
  await dlg.getByLabel('Place').fill('Gym Esempio');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByRole('button', { name: /^Gym, from 18:00 to 19:00, at Gym Esempio, repeating/ })).toBeVisible();
  await page.getByRole('button', { name: /^Gym, / }).click();
  await dlg.getByRole('button', { name: 'Delete' }).click();
  await expect(dlg.getByText('Delete every occurrence of this repeating event?')).toBeVisible();
  await dlg.getByRole('button', { name: 'Keep it' }).click();
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  expect((await stored(request)).filter((e) => e.title === 'Gym')).toHaveLength(1);
});

test('changed on the phone meanwhile: the page says so and shows the latest version', async ({ page, request }) => {
  const d = addDays(T(), 1);
  await signIn(page, `#/day/${d}`);
  await page.getByRole('button', { name: /^Dinner with friends/ }).click();
  const dlg = page.getByRole('dialog', { name: 'Edit event' });
  await dlg.getByLabel('Title').fill('Dinner moved');
  expect((await request.post('/_e2e/touch?title=Dinner%20with%20friends')).ok()).toBeTruthy();
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByText('This event was changed somewhere else in the meantime: here is the latest version.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Dinner with friends/ })).toBeVisible();
  await page.getByRole('button', { name: /^Dinner with friends/ }).click();
  await expect(dlg.getByLabel('Notes')).toHaveValue('Bring the cake (changed on the phone)');
});

test('add to iPhone or Mac: the address and the user, never a password', async ({ page }) => {
  await signIn(page, `#/day/${T()}`);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Add to iPhone or Mac' }).click();
  const dlg = page.getByRole('dialog', { name: 'Add the calendar to iPhone or Mac' });
  await expect(dlg.getByText('calendar.example.invalid', { exact: true })).toBeVisible();
  await expect(dlg.getByText('raoul', { exact: true })).toBeVisible();
  await expect(dlg.getByText('the password of this device (from its QR code)')).toBeVisible();
  await bigTargets(page);
  await axe(page, 'devices');
  await dlg.getByRole('button', { name: 'Done' }).click();
  await expect(dlg).toBeHidden();
});

test('another person of the family: their own user, and the shared calendar says it is shared', async ({ page }) => {
  // the backend answers for the person signed in: their CalDAV user, their calendars and then Famiglia (shared)
  await page.route('**/api/v1/me', (route) => route.fulfill({ json: {
    user: 'user-a', name: 'Person A', email: 'a@example.invalid', davUrl: 'https://calendar.example.invalid/dav/',
    davUser: 'user-a', timezone: 'Europe/Rome', envLabel: 'e2e' } }));
  await page.route('**/api/v1/calendars', (route) => route.fulfill({ json: { calendars: [
    { id: 'personal', name: 'Personal', color: '#7e0681', default: true, shared: false },
    { id: 'famiglia', name: 'Famiglia', color: '#2e7d32', default: false, shared: true }] } }));
  await signIn(page, `#/day/${T()}`);
  await page.getByRole('button', { name: 'New event' }).click();
  const form = page.getByRole('dialog', { name: 'New event' });
  const pick = form.getByLabel('Calendar', { exact: true });
  await expect(pick).toHaveValue('personal');
  await expect(pick.locator('option')).toHaveText(['Personal', 'Famiglia (shared with the family)']);
  await form.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Add to iPhone or Mac' }).click();
  const dlg = page.getByRole('dialog', { name: 'Add the calendar to iPhone or Mac' });
  await expect(dlg.getByText('user-a', { exact: true })).toBeVisible();
  await expect(dlg.getByText(/^Famiglia is shared: everyone in the family sees it/)).toBeVisible();
  await axe(page, 'devices-shared');
  await dlg.getByRole('button', { name: 'Done' }).click();
});

test('sign out goes back to the sign-in screen', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in with raoulrondinella.dev' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('link', { name: 'Sign in with raoulrondinella.dev' })).toBeVisible();
});

test('the env badge of the backend is shown', async ({ page }) => {
  await signIn(page);
  await expect(page.locator('#env')).toHaveText('e2e');
});

test.describe('in Italian', () => {
  test.use({ locale: 'it-IT' });

  test('texts and dates follow the browser language', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Calendario' })).toBeVisible();
    await page.getByRole('link', { name: 'Entra con raoulrondinella.dev' }).click();
    await expect(page.getByRole('button', { name: 'Oggi' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mese' })).toBeVisible();
    await page.goto(`/#/day/${addDays(T(), 1)}`);
    await expect(page.getByRole('button', { name: /^Dinner with friends, dalle 20:00 alle 22:00, a Trattoria Esempio/ })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'it');
    await page.getByRole('button', { name: 'Nuovo evento' }).click();
    await expect(page.getByRole('dialog', { name: 'Nuovo evento' }).getByLabel('Titolo')).toBeVisible();
    await axe(page, 'italian');
  });
});
