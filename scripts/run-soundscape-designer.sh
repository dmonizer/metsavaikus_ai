#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"

PORT="${PORT:-3001}"
HOST="${HOST:-0.0.0.0}"
OPEN_BROWSER="false"
EXTRA_ARGS=()

print_usage() {
  cat <<'EOF'
Usage: scripts/run-soundscape-designer.sh [options] [-- <extra vite args>]

Options:
  -p, --port <port>   Port to listen on (default: 3001 or $PORT)
  -H, --host <host>   Host interface to bind (default: 0.0.0.0 or $HOST)
  -o, --open          Open the designer in the default browser
  -h, --help          Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -p|--port)
      PORT="$2"
      shift 2
      ;;
    -H|--host)
      HOST="$2"
      shift 2
      ;;
    -o|--open)
      OPEN_BROWSER="true"
      shift
      ;;
    -h|--help)
      print_usage
      exit 0
      ;;
    --)
      shift
      EXTRA_ARGS+=("$@")
      break
      ;;
    *)
      EXTRA_ARGS+=("$1")
      shift
      ;;
  esac
done

cd "${REPO_ROOT}"

if [[ ! -x "${REPO_ROOT}/node_modules/.bin/vite" ]]; then
  echo "Error: vite not found in ${REPO_ROOT}/node_modules/.bin. Run 'npm install' first." >&2
  exit 1
fi

VITE_ARGS=(
  --config "${REPO_ROOT}/vite.soundscape-designer.config.ts"
  --port "${PORT}"
  --host "${HOST}"
)

if [[ "${OPEN_BROWSER}" == "true" ]]; then
  VITE_ARGS+=(--open)
fi

if [[ ${#EXTRA_ARGS[@]} -gt 0 ]]; then
  VITE_ARGS+=("${EXTRA_ARGS[@]}")
fi

echo "Starting Metsavaikus Soundscape Designer on http://localhost:${PORT}/"
exec "${REPO_ROOT}/node_modules/.bin/vite" "${VITE_ARGS[@]}"
