#!/usr/bin/env bash
# Runs scripts/check-credits.sql on the local stack, creating its throwaway users first.
set -euo pipefail
cd "$(dirname "$0")/.."
make_user() { openssl rand -base64 18 | aws amplifygen3 local backend user create --email "$1@example.test" "${@:2}" >/dev/null 2>&1 || true; }
for u in check-a check-admin check-b; do make_user "$u" --email-verified; done
make_user check-c
aws amplifygen3 local db query "$(cat scripts/check-credits.sql)" 2>&1 | tail -3
