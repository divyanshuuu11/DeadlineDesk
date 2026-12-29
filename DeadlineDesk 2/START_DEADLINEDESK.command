#!/bin/zsh
# Double-click launcher for macOS. Does not terminate existing processes.
cd "$(dirname "$0")" || exit 1
printf '\n\033[1;34mDeadlineDesk OS 3.0\033[0m\n\n'
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed or not on your PATH. Open Terminal and install Node.js, then run npm start."
  read -r "?Press Enter to close..."
  exit 1
fi
if lsof -nP -iTCP:8123 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port 8123 is already in use, probably by the old DeadlineDesk server."
  echo "Stop the old DeadlineDesk terminal with Control + C, then open this launcher again."
  echo "Do not kill unrelated processes. Current port owner:"
  lsof -nP -iTCP:8123 -sTCP:LISTEN
  echo
  read -r "?Press Enter to close..."
  exit 1
fi
printf 'Website URL: http://127.0.0.1:8123/\n'
printf 'Leave this window open while using DeadlineDesk.\n'
printf 'Ollama should be running for real local DeskPilot AI.\n\n'
node server.js
printf '\nServer stopped.\n'
read -r "?Press Enter to close..."
