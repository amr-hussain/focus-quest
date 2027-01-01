#!/bin/sh
# Starts Focus Quest from a git checkout on Linux or macOS.
# Usage: ./start.sh [start|stop|status|install|uninstall] [--no-browser]
set -eu
cd "$(dirname "$0")"
command -v python3 >/dev/null || { echo "Focus Quest needs Python 3.10 or newer: https://www.python.org/downloads/" >&2; exit 1; }
exec python3 -m server "$@"
