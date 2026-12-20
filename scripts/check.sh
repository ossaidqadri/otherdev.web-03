#!/usr/bin/env bash
# Checks that must pass before a PR. Runs from a fresh clone on Ubuntu (cloud
# sessions via the Stop hook, and CI) and on macOS. Runs every check, then lists
# what failed and exits 1 if anything did. Slow checks live in CI only.
set -uo pipefail
cd "$(dirname "$0")/.."
failed=()
run() { local name=$1; shift; echo "== $name"; if "$@"; then echo "ok: $name"; else echo "FAIL: $name"; failed+=("$name"); fi; }
command -v bun >/dev/null || { curl -fsSL https://bun.sh/install | bash >/dev/null && export PATH="$HOME/.bun/bin:$PATH"; }
cd astro
run "install" bun install --frozen-lockfile
run "biome" bun run lint
run "typecheck" bun run typecheck

if ((${#failed[@]})); then printf 'failed: %s\n' "${failed[@]}"; exit 1; fi
echo "all checks passed"
