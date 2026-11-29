#!/bin/bash
# Starts the API (5000) and the frontend (5500), then opens the browser. Ctrl+C stops both.
cd "$(dirname "$0")"
(cd backend && npm start) &
(cd frontend && python3 -m http.server 5500) &
sleep 3
xdg-open http://localhost:5500 >/dev/null 2>&1 || true
trap 'kill 0' INT TERM
wait
