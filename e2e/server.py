"""The site on one origin for the browser tests: the pages of web/ and a fake of the calendar-backend API (the contract
in README, "API"), in memory, standard library only. Plain http on 127.0.0.1.

    python e2e/server.py          # http://127.0.0.1:8000

The fake keeps the rules the pages depend on: a session cookie (set by the fake sign-in), the header X-Calendar and a
JSON body type on every change (403 csrf otherwise), local times of Europe/Rome, all-day ends exclusive, ETags (409 on
a stale one), recurring events expanded into occurrences that share the id, only title/place/notes changed on them.

Test-only endpoints, never in the real site:
    GET  /_e2e/signin?next=/...   sets the session cookie (the real site goes through Zitadel)
    POST /_e2e/reset              the made-up events again, sign-in allowed, no forced conflict
    POST /_e2e/deny               the next sign-in ends with /?login=not-allowed
    POST /_e2e/touch?title=...    changes that event behind the page's back (a phone did it): its ETag changes
    GET  /_e2e/events             every stored event (to check what the page sent)
"""
import json
import mimetypes
import os
import secrets
import threading
import urllib.parse
from datetime import date, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(os.path.dirname(HERE), "web")
PORT = int(os.environ.get("E2E_PORT", "8000"))
TZ = ZoneInfo("Europe/Rome")
COOKIE = "calendar_session"
CSP = ("default-src 'self'; img-src 'self' data:; style-src 'self'; font-src 'self'; connect-src 'self'; "
       "manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'")
mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("font/woff2", ".woff2")

lock = threading.Lock()
store = {}
flags = {"deny": False}
sessions = set()


def today():
    return datetime.now(TZ).date()


def seed():
    """Made-up events around today: a lunch today, a dinner tomorrow, a holiday the day after, a weekly gym on today's
    weekday (recurring), a two-day trip next week."""
    t = today()
    store.clear()

    def add(title, start, end, all_day=False, location="", notes="", rrule_weeks=0):
        href = f"{secrets.token_hex(6)}.ics"
        store[href] = {"calendar": "personal", "href": href, "uid": secrets.token_hex(8), "title": title, "start": start,
                       "end": end, "allDay": all_day, "location": location, "notes": notes, "weekly": rrule_weeks,
                       "etag": '"' + secrets.token_hex(4) + '"'}

    def at(d, hm):
        h, m = map(int, hm.split(":"))
        return datetime(d.year, d.month, d.day, h, m, tzinfo=TZ)

    add("Team lunch", at(t, "12:30"), at(t, "13:30"), location="Canteen")
    add("Dinner with friends", at(t + timedelta(days=1), "20:00"), at(t + timedelta(days=1), "22:00"),
        location="Trattoria Esempio", notes="Bring the cake")
    add("Holiday", t + timedelta(days=2), t + timedelta(days=3), all_day=True)
    add("Gym", at(t - timedelta(days=28), "18:00"), at(t - timedelta(days=28), "19:00"), rrule_weeks=20)
    add("Trip", t + timedelta(days=8), t + timedelta(days=10), all_day=True)


def iso(v):
    return v.isoformat() if isinstance(v, date) and not isinstance(v, datetime) else v.isoformat(timespec="seconds")


def out(e, start=None, end=None, rid=None):
    return {"id": f"{e['calendar']}/{e['href']}", "calendar": e["calendar"], "href": e["href"], "uid": e["uid"],
            "title": e["title"], "start": iso(start or e["start"]), "end": iso(end or e["end"]), "allDay": e["allDay"],
            "location": e["location"], "notes": e["notes"], "recurring": bool(e["weekly"]),
            "recurrenceId": rid, "etag": e["etag"]}


def occurrences(e, lo, hi):
    """lo, hi: aware datetimes (local midnight of the range)."""
    if not e["weekly"]:
        s, en = e["start"], e["end"]
        if e["allDay"]:
            s, en = datetime.combine(s, datetime.min.time(), TZ), datetime.combine(en, datetime.min.time(), TZ)
        if s < hi and en > lo:
            yield out(e)
        return
    for i in range(e["weekly"]):
        s = e["start"] + timedelta(weeks=i)
        en = e["end"] + timedelta(weeks=i)
        if s < hi and en > lo:
            yield out(e, s, en, iso(s))


def parse_local(v, all_day):
    if all_day:
        return date.fromisoformat(v)
    d = datetime.fromisoformat(v)
    if d.tzinfo is None:
        d = d.replace(tzinfo=TZ)
    return d


class Bad(Exception):
    def __init__(self, status, code, field=None, message=""):
        super().__init__(code)
        self.status, self.code, self.field, self.message = status, code, field, message


def validate(body, existing=None):
    if not isinstance(body, dict):
        raise Bad(400, "invalid", "title", "A JSON object is needed.")
    title = str(body.get("title") or "").strip()
    if not title or len(title) > 200:
        raise Bad(400, "invalid", "title", "A title of 1 to 200 characters.")
    if body.get("calendar", "personal") != "personal" and existing is None:
        raise Bad(400, "invalid", "calendar", "Unknown calendar.")
    if len(str(body.get("location") or "")) > 200 or len(str(body.get("notes") or "")) > 4000:
        raise Bad(400, "invalid", "notes", "Too long.")
    all_day = bool(body.get("allDay"))
    try:
        start = parse_local(str(body.get("start") or ""), all_day)
    except ValueError:
        raise Bad(400, "invalid", "start", "Not a valid start.") from None
    try:
        end = parse_local(str(body.get("end") or ""), all_day) if body.get("end") else (
            start + timedelta(days=1) if all_day else start + timedelta(hours=1))
    except ValueError:
        raise Bad(400, "invalid", "end", "Not a valid end.") from None
    if end <= start:
        raise Bad(400, "invalid", "end", "The end must come after the start.")
    return {"title": title, "location": str(body.get("location") or "").strip(),
            "notes": str(body.get("notes") or "").strip(), "allDay": all_day, "start": start, "end": end}


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def send_json(self, code, obj=None, headers=None):
        raw = b"" if obj is None else json.dumps(obj).encode()
        self.send_response(code)
        if obj is not None:
            self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(raw)

    def redirect(self, to, cookie=None):
        self.send_response(302)
        self.send_header("Location", to)
        self.send_header("Content-Length", "0")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()

    def signed_in(self):
        for part in (self.headers.get("Cookie") or "").split(";"):
            k, _, v = part.strip().partition("=")
            if k == COOKIE and v in sessions:
                return True
        return False

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n) if n else b""
        if not raw:
            return None
        try:
            return json.loads(raw)
        except ValueError:
            raise Bad(400, "invalid", "title", "Not JSON.") from None

    def handle_any(self, method):
        u = urllib.parse.urlsplit(self.path)
        q = dict(urllib.parse.parse_qsl(u.query))
        p = u.path
        try:
            if p.startswith("/_e2e/"):
                return self.e2e(method, p, q)
            if p == "/api/health":
                return self.send_json(200, {"ok": True})
            if p == "/auth/login" and method == "GET":
                nxt = q.get("next") or "/"
                if not nxt.startswith("/") or nxt.startswith("//"):
                    nxt = "/"
                if flags["deny"]:
                    flags["deny"] = False
                    return self.redirect("/?login=not-allowed")
                return self.redirect("/_e2e/signin?" + urllib.parse.urlencode({"next": nxt}))
            if p.startswith("/api/") or p.startswith("/auth/"):
                if method != "GET" and (self.headers.get("X-Calendar") != "1"
                                        or not (self.headers.get("Content-Type") or "").startswith("application/json")):
                    return self.send_json(403, {"error": "csrf", "message": "Missing X-Calendar header."})
                if p == "/auth/logout" and method == "POST":
                    for part in (self.headers.get("Cookie") or "").split(";"):
                        k, _, v = part.strip().partition("=")
                        if k == COOKIE:
                            sessions.discard(v)
                    return self.send_json(200, {"redirect": "/"}, {"Set-Cookie": f"{COOKIE}=; Path=/; Max-Age=0"})
                if not self.signed_in():
                    return self.send_json(401, {"error": "unauthorized", "message": "Sign in first."})
                return self.api(method, p, q)
            if method != "GET":
                return self.send_json(405, {"error": "method"})
            return self.static(p)
        except Bad as e:
            return self.send_json(e.status, {k: v for k, v in (("error", e.code), ("field", e.field),
                                                                 ("message", e.message or e.code)) if v})

    def e2e(self, method, p, q):
        if p == "/_e2e/signin":
            token = secrets.token_hex(16)
            sessions.add(token)
            nxt = q.get("next") or "/"
            return self.redirect(nxt if nxt.startswith("/") else "/", f"{COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax")
        with lock:
            if p == "/_e2e/reset":
                seed()
                flags["deny"] = False
                return self.send_json(200, {"ok": True})
            if p == "/_e2e/deny":
                flags["deny"] = True
                return self.send_json(200, {"ok": True})
            if p == "/_e2e/touch":
                for e in store.values():
                    if e["title"] == q.get("title"):
                        e["notes"] = (e["notes"] + " (changed on the phone)").strip()
                        e["etag"] = '"' + secrets.token_hex(4) + '"'
                        return self.send_json(200, {"ok": True})
                return self.send_json(404, {"error": "not_found"})
            if p == "/_e2e/events":
                return self.send_json(200, {"events": [out(e) for e in store.values()]})
        return self.send_json(404, {"error": "not_found"})

    def api(self, method, p, q):
        if p == "/api/v1/me" and method == "GET":
            return self.send_json(200, {"user": "raoul", "name": "Test Person", "email": "person@example.invalid",
                                        "davUrl": "https://calendar.example.invalid/dav/", "davUser": "raoul",
                                        "timezone": "Europe/Rome", "envLabel": "e2e"})
        if p == "/api/v1/calendars" and method == "GET":
            return self.send_json(200, {"calendars": [{"id": "personal", "name": "Personal", "color": "#7e0681",
                                                       "default": True}]})
        if p == "/api/v1/events" and method == "GET":
            try:
                lo, hi = date.fromisoformat(q.get("from", "")), date.fromisoformat(q.get("to", ""))
            except ValueError:
                raise Bad(400, "range", None, "from and to are dates") from None
            if hi <= lo or (hi - lo).days > 92:
                raise Bad(400, "range", None, "At most 92 days.")
            lo_t = datetime.combine(lo, datetime.min.time(), TZ)
            hi_t = datetime.combine(hi, datetime.min.time(), TZ)
            with lock:
                evs = [o for e in store.values() for o in occurrences(e, lo_t, hi_t)]
            return self.send_json(200, {"from": lo.isoformat(), "to": hi.isoformat(), "timezone": "Europe/Rome",
                                        "events": evs})
        if p == "/api/v1/events" and method == "POST":
            v = validate(self.body())
            with lock:
                href = f"{secrets.token_hex(6)}.ics"
                store[href] = dict(v, calendar="personal", href=href, uid=secrets.token_hex(8), weekly=0,
                                   etag='"' + secrets.token_hex(4) + '"')
                return self.send_json(201, {"event": out(store[href])})
        parts = p.split("/")
        if len(parts) == 6 and parts[:4] == ["", "api", "v1", "events"]:
            cal, href = urllib.parse.unquote(parts[4]), urllib.parse.unquote(parts[5])
            with lock:
                e = store.get(href)
                if not e or e["calendar"] != cal:
                    raise Bad(404, "not_found", None, "No such event.")
                if method == "PUT":
                    body = self.body() or {}
                    if body.get("etag") != e["etag"]:
                        raise Bad(409, "changed", None, "The event changed in the meantime.")
                    v = validate(body, e)
                    if e["weekly"]:
                        v = {k: v[k] for k in ("title", "location", "notes")}
                    e.update(v)
                    e["etag"] = '"' + secrets.token_hex(4) + '"'
                    return self.send_json(200, {"event": out(e)})
                if method == "DELETE":
                    if q.get("etag") != e["etag"]:
                        raise Bad(409, "changed", None, "The event changed in the meantime.")
                    del store[href]
                    return self.send_json(204)
        return self.send_json(404, {"error": "not_found", "message": "No such route."})

    def static(self, p):
        rel = os.path.normpath(urllib.parse.unquote(p).lstrip("/")) if p != "/" else "index.html"
        path = os.path.join(WEB, rel)
        if rel.startswith("..") or not os.path.isfile(path):
            path = os.path.join(WEB, "index.html")
        with open(path, "rb") as f:
            raw = f.read()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(path)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-cache")
        if path.endswith(".html"):
            self.send_header("Content-Security-Policy", CSP)
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        self.handle_any("GET")

    def do_POST(self):
        self.handle_any("POST")

    def do_PUT(self):
        self.handle_any("PUT")

    def do_DELETE(self):
        self.handle_any("DELETE")


if __name__ == "__main__":
    seed()
    print(f"calendar-app e2e on http://127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
