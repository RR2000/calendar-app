#!/usr/bin/env bash
# The image's nginx on its own (CI): config accepted, and every route goes where the stack expects. Two tiny fake
# upstreams on a throwaway Docker network, named like the services of the stack calendar (api:8080, radicale:5232),
# answer with the method, path and the headers that matter, so the routing is checked, not only the syntax.
#   bash tools/nginx-check.sh <image>
set -euo pipefail
img=${1:?image}
net=calendar-check-$$
cleanup() { docker rm -f "$net-web" "$net-api" "$net-dav" > /dev/null 2>&1 || true; docker network rm "$net" > /dev/null 2>&1 || true; }
trap cleanup EXIT

docker run --rm "$img" nginx -t

docker network create "$net" > /dev/null
echo_server='
import http.server, json, sys
class H(http.server.BaseHTTPRequestHandler):
    def any(self):
        n = int(self.headers.get("Content-Length") or 0)
        self.rfile.read(n)
        body = json.dumps({"who": sys.argv[1], "method": self.command, "path": self.path,
                           "script": self.headers.get("X-Script-Name"), "auth": self.headers.get("Authorization"),
                           "remote_user": self.headers.get("X-Remote-User")}).encode()
        self.send_response(207 if self.command == "PROPFIND" else 200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    do_GET = do_POST = do_PUT = do_DELETE = do_PROPFIND = do_REPORT = do_MKCALENDAR = do_OPTIONS = any
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("0.0.0.0", int(sys.argv[2])), H).serve_forever()
'
docker run -d --name "$net-api" --network "$net" --network-alias api python:3.13-alpine python -c "$echo_server" api 8080 > /dev/null
docker run -d --name "$net-dav" --network "$net" --network-alias radicale python:3.13-alpine python -c "$echo_server" radicale 5232 > /dev/null
docker run -d --name "$net-web" --network "$net" -p 127.0.0.1:18096:80 "$img" > /dev/null
for _ in $(seq 1 30); do curl -fs -o /dev/null http://127.0.0.1:18096/ && break; sleep 1; done

fail=0
check() { if eval "$2"; then echo "ok   $1"; else echo "FAIL $1"; fail=1; fi; }
B=http://127.0.0.1:18096
page_headers=$(curl -s -D - -o /dev/null $B/)
check "page: CSP with connect-src 'self' and frame-ancestors 'none'" \
  "grep -qi \"^content-security-policy: .*connect-src 'self'.*frame-ancestors 'none'\" <<< \"\$page_headers\""
check "page: nosniff" "grep -qi '^x-content-type-options: nosniff' <<< \"\$page_headers\""
check "an app route falls back to index.html" "curl -s $B/some/where | grep -q '<title>Calendar</title>'"
for p in caldav carddav; do
  h=$(curl -s -D - -o /dev/null $B/.well-known/$p)
  check "/.well-known/$p: 301 to /dav/" "grep -q '^HTTP/1.1 301' <<< \"\$h\" && grep -qiE '^location: (http://[^/]+)?/dav/\s*$' <<< \"\$h\""
done
api=$(curl -s -X POST -H 'X-Calendar: 1' -H 'Content-Type: application/json' -d '{}' "$B/api/v1/events?from=x")
check "/api/ goes to api:8080 with path and query" "grep -q '\"who\": \"api\"' <<< '$api' && grep -q '\"path\": \"/api/v1/events?from=x\"' <<< '$api'"
auth=$(curl -s "$B/auth/login?next=%2F")
check "/auth/ goes to api:8080" "grep -q '\"who\": \"api\"' <<< '$auth'"
dav=$(printf 'raoul:x' | base64)
out=$(curl -s -X PROPFIND -H "Authorization: Basic $dav" -H 'X-Remote-User: someone' -H 'Depth: 0' "$B/dav/raoul/personal/")
check "/dav/ goes to radicale:5232 without the /dav prefix" "grep -q '\"who\": \"radicale\"' <<< '$out' && grep -q '\"path\": \"/raoul/personal/\"' <<< '$out'"
check "/dav/: X-Script-Name /dav, Authorization passed" "grep -q '\"script\": \"/dav\"' <<< '$out' && grep -q '\"auth\": \"Basic ' <<< '$out'"
check "/dav/: an X-Remote-User from outside never reaches Radicale" "grep -q '\"remote_user\": null' <<< '$out'"
sh=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Basic $dav" -d '{}' "$B/dav/.sharing/v1/map/list")
sh2=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Basic $dav" -d '{}' "$B/dav/%2Esharing/v1/map/create")
check "/dav/.sharing (Radicale's sharing API) is closed, also encoded" "[ '$sh' = 403 ] && [ '$sh2' = 403 ]"
mk=$(curl -s -X MKCALENDAR -H "Authorization: Basic $dav" "$B/dav/raoul/new/")
check "/dav/: MKCALENDAR passes" "grep -q '\"method\": \"MKCALENDAR\"' <<< '$mk'"
logs=$(docker logs "$net-web" 2>&1)
check "access log without CalDAV paths or query strings" "! grep -qE 'raoul/personal|from=x|next=' <<< \"\$logs\""
check "access log has the path classes" "grep -q '\"PROPFIND /dav/...\" 207' <<< \"\$logs\" && grep -q '\"POST /api/...\" 200' <<< \"\$logs\""
[ $fail = 0 ] || { echo "--- access log"; grep -v docker-entrypoint <<< "$logs" | grep -vE '^[0-9]+-on|info:' || true; }
exit $fail
