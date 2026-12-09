#!/usr/bin/env bash
# Source lives on the Mac; node_modules, Docker and the Amplify local stack live on the Omen.
set -euo pipefail

HOST="${CHECKIN_HOST:-omen}"
REMOTE_DIR="sources/checkin-call"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
REMOTE_ENV='export PATH=$HOME/.local/bin:$PATH AWS_AMPLIFY_TELEMETRY=0 AWS_PROFILE=checkin AWS_REGION=us-east-1; cd ~/'"$REMOTE_DIR"

sync() {
  rsync -a --delete \
    --exclude .git --exclude node_modules --exclude .next --exclude .amplify \
    --exclude .secrets --exclude amplify.local.json --exclude '.env*' --exclude infra/state.env --exclude worker/dist \
    "$HERE/" "$HOST:$REMOTE_DIR/"
}

remote() { ssh "$HOST" "$REMOTE_ENV; $*" 2> >(grep -v omakub >&2); }

case "${1:-help}" in
  sync) sync ;;
  install) sync; remote "npm ci" ;;
  up)
    sync
    remote "nohup aws amplifygen3 local run --port 3301 > /tmp/checkin-local-run.log 2>&1 < /dev/null &"
    echo "Started. Logs: deploy/omen-dev.sh logs   Browse: deploy/omen-dev.sh tunnel"
    ;;
  down) remote "aws amplifygen3 local stop; pkill -f 'next dev -p 3300' || true" ;;
  logs) remote "tail -n ${2:-60} /tmp/checkin-local-run.log" ;;
  status) remote "aws amplifygen3 local status" ;;
  tunnel)
    echo "App http://localhost:3300  Backend http://localhost:3301  Mail http://localhost:8025  DB console http://localhost:54323"
    ssh -N -L 3300:localhost:3300 -L 3301:localhost:3301 -L 8025:localhost:8025 -L 54323:localhost:54323 "$HOST"
    ;;
  check) sync; remote "npm run lint && npx tsc --noEmit && npm run build" ;;
  migrate) sync; remote "aws amplifygen3 local migration apply" ;;
  amplify) shift; sync; remote "aws amplifygen3 $*" ;;
  run) shift; sync; remote "$*" ;;
  *)
    cat <<'EOF'
deploy/omen-dev.sh sync|install|up|down|logs [n]|status|tunnel|check|migrate|amplify <args>|run <cmd>
EOF
    ;;
esac
