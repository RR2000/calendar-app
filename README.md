# calendar-app

The pages of calendar.raoulrondinella.dev: month, week and day views of a CalDAV calendar (Radicale), behind the
single login of raoulrondinella.dev. The API lives in [RR2000/calendar-backend](https://github.com/RR2000/calendar-backend);
the stack that runs both is `calendar` in the homelab repository.

Plain files, no build: HTML, CSS and ES modules in `web/`, served by nginx. The image is
`ghcr.io/rr2000/calendar-app` (`:main` and `:sha-<commit>`), built and pushed by CI on main only.

## What the page does

- Signed out: one button, "Sign in with raoulrondinella.dev" (`/auth/login?next=<path and hash>`), and a message for
  `?login=failed|expired|unavailable|not-allowed`.
- Signed in: month, week and day views (`#/month/2026-12-01`, `#/week/...`, `#/day/...`), Today, previous and next,
  keyboard `t m w d n`. Phones open on the day view with a strip of the week. Weeks start on Monday, times are 24 hours,
  in the calendar's time zone from `/api/v1/me`.
- New, change and delete events: title, all day, start and end, place, notes, calendar. An all-day event's end date
  is inclusive on the page and exclusive in the API. Repeating events: only title, place and notes change here; delete
  removes every occurrence. A 409 reloads and says the event changed elsewhere.
- "Add to iPhone or Mac": server host and user name from `/api/v1/me` (`davUrl`, `davUser`: each person of the family
  has their own), the steps, no secrets.
- Every person sees their own calendars and the shared one (`shared: true` from `/api/v1/calendars`, Famiglia), which
  says "(shared with the family)" where a calendar is picked; the device dialog explains it.
- English, Italian when the browser asks for it.

## Routes (nginx.conf)

The container listens on port 80; the stack publishes it on host port 8096 (swag in front).

| path | goes to |
|---|---|
| `/api/`, `/auth/` | `http://api:8080` (calendar-backend), resolved at request time (Docker DNS 127.0.0.11) |
| `/dav/` | `http://radicale:5232` with the `/dav` prefix taken off and `X-Script-Name: /dav`; Authorization passed, `X-Remote-User` dropped, no caching, body up to 2 MB, 120 s read timeout, every WebDAV method |
| `/dav/.sharing` | 403: Radicale's sharing API is closed to clients (shares are written by the deploy only) |
| `/dav`, `/.well-known/caldav`, `/.well-known/carddav` | 301 to `/dav/` |
| anything else | the page, with a strict Content-Security-Policy (`'self'` only, no inline code) and `index.html` as fallback |

The access log has the method, a path class (`/api/...`, `/auth/...`, `/dav/...`), the status, the size and the time:
no CalDAV paths, no query strings.

## API used

Same origin, JSON. Unsafe methods send `X-Calendar: 1` and `Content-Type: application/json`.
`GET /api/v1/me`, `POST /auth/logout`, `GET /api/v1/calendars`, `GET /api/v1/events?from=&to=` (to exclusive),
`POST /api/v1/events`, `PUT /api/v1/events/<calendar>/<href>` and `DELETE ...?etag=` (409 when the etag is old).
The contract is described in calendar-backend; `e2e/server.py` is a fake of it for the tests.

## Design system

`web/ds/` is a copy of [RR2000/design-system](https://github.com/RR2000/design-system) at commit `3c08476`
(Grafite, palette B): `css/tokens.css`, `css/base.css`, `fonts/`, `assets/mark.svg`. To update it, copy the same files
from a newer commit and change the commit here. Light and dark follow the system; numbers and times are in
JetBrains Mono.

The icons in `web/icons/` come from `web/icons/favicon.svg`; the PNGs are drawn by `python tools/icons.py` (Pillow).

## Tests

GitHub Actions only (`.github/workflows/ci.yml`), on ubuntu-24.04:

- `e2e`: Playwright against `e2e/server.py` (Python standard library, data in memory, made-up events): WebKit at
  iPhone 15 and iPhone 16 Pro Max size and desktop Chromium, time zone Europe/Rome; sign-in, the three views, create,
  change, delete, repeating events, 409, sign out, English and Italian, axe (WCAG 2.2 AA) in light and dark, no
  sideways scroll, touch targets.
- `image`: builds the image, `nginx -t`, then `tools/nginx-check.sh` with fake `api` and `radicale` upstreams: headers
  of the page, where `/api`, `/auth` and `/dav` land, the redirects, the access log. On main it pushes the image.

To run the fake backend by hand: `python e2e/server.py` (port 8000; `/_e2e/signin` signs in).

## License

MIT, see [LICENSE](LICENSE). The fonts keep their OFL licenses (`web/ds/fonts/`).
