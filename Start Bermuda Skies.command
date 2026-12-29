#!/bin/bash
# Double-click to play. Starts the local server and opens the game in your browser.
# Leave the Terminal window open while you fly; close it (or press Ctrl+C) to stop.
cd "$(dirname "$0")" || exit 1
PORT=8123
URL="http://127.0.0.1:$PORT"

stop() { echo; echo "$1"; echo; read -n 1 -s -r -p "Press any key to close this window."; exit 1; }
open_game() { open -a "Google Chrome" "$URL" 2>/dev/null || open "$URL"; }

# A double-clicked script does not load your shell settings, so look for Node in the usual places.
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
command -v node >/dev/null 2>&1 || stop "Node.js was not found. Install it from https://nodejs.org and try again."

# Already running? Just open it.
if curl -s --max-time 2 "http://127.0.0.1:$PORT/" | grep -q "Bermuda Skies"; then
  echo "Bermuda Skies is already running."
  open_game
  exit 0
fi

# Something else on the port? Take the next free one, so we never open another program's page.
while curl -s --max-time 1 -o /dev/null "http://localhost:$PORT/" || curl -s --max-time 1 -o /dev/null "http://127.0.0.1:$PORT/"; do
  PORT=$((PORT + 1))
  [ "$PORT" -gt 8140 ] && stop "No free port found."
done
URL="http://127.0.0.1:$PORT"

if [ ! -d node_modules/three ]; then
  echo "First run: installing what the game needs (needs internet)..."
  npm install --omit=dev || stop "The install failed. See the messages above."
fi

# Open the browser once the server answers.
( for i in $(seq 1 50); do
    curl -s --max-time 1 "http://127.0.0.1:$PORT/" >/dev/null && { open_game; break; }
    sleep 0.2
  done ) &

echo "Leave this window open while you play. Close it to stop."
PORT=$PORT node server.js || stop "The game server stopped. Is something else using port $PORT?"
