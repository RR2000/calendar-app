# syntax=docker/dockerfile:1
# Static files, no build step: nginx serves web/, passes /api and /auth to the service "api" (calendar-backend) and
# /dav/ to the service "radicale" (CalDAV of the phones and the Mac) of the stack calendar.
FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY web/ /usr/share/nginx/html/
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
