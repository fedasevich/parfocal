#!/bin/bash
source "$(dirname "$0")/env.sh"
COMMIT="$(git -C "$MAIN" rev-parse --verify "${1:?usage: ship.sh COMMIT [--check-only]}^{commit}")" || exit 1
LOGS="${PARFOCAL_SHIP_LOGS:-$(mktemp -d -t parfocal-ship)}"
START=$(date +%s)
say() { echo "[$(($(date +%s) - START))s] $*"; }
FREE_GB=$(df -g "$MAIN" | awk 'NR==2 {print $4}')
[ "$FREE_GB" -ge 12 ] || { say "STOP only $FREE_GB GB of disk space free"; exit 1; }
cd "$LEAD" || exit 1
[ -z "$(git status --porcelain)" ] || { say "STOP the lead worktree has changes"; exit 1; }
git fetch -q --tags origin
git merge-base --is-ancestor origin/main "$COMMIT" || { say "STOP origin/main has commits that this one lacks"; exit 1; }
git checkout -q --detach "$COMMIT"
pnpm install --frozen-lockfile --prefer-offline >"$LOGS/install.log" 2>&1 || { say "STOP pnpm install failed"; exit 1; }
uv sync -q --all-packages --all-groups --all-extras >>"$LOGS/install.log" 2>&1 || { say "STOP uv sync failed"; exit 1; }
TAG="$(git describe --tags --abbrev=0)"
PASSED="$(git rev-parse --path-format=absolute --git-dir)/ship-passed"
mkdir -p "$PASSED"
base_of() {
  local passed
  passed="$(cat "$PASSED/$1" 2>/dev/null)"
  if [ -n "$passed" ] && git merge-base --is-ancestor "$TAG" "$passed" 2>/dev/null && git merge-base --is-ancestor "$passed" "$COMMIT"; then
    echo "$passed"
  else
    echo "$TAG"
  fi
}
SPECS="$(python3 "$LEAD/scripts/lead/affected.py" specs "$(base_of browser)" "$COMMIT")"
TESTS="$(python3 "$LEAD/scripts/lead/affected.py" database "$(base_of database)" "$COMMIT")"
say "since $TAG, without what already passed: $(wc -w <<<"$SPECS" | xargs) browser files, $(wc -w <<<"$TESTS" | xargs) database files, logs in $LOGS"

verify() {
  TURBO_CONCURRENCY=4 bash scripts/verify-changed.sh "$(base_of verify)" || return 1
  if git diff --name-only "$TAG" "$COMMIT" | grep -qE '^(scripts|apps/web/src/routes)/'; then
    python3 -m unittest discover -s scripts -p "test_*.py"
  fi
}
browser() {
  if ! git diff --quiet "$(base_of browser)" "$COMMIT" -- packages/ui; then
    (cd packages/ui && pnpm exec storybook build --quiet && pnpm exec playwright test --workers=4 --retries=1 --reporter=line) || return 1
  fi
  [ -z "$SPECS" ] && return 0
  cd apps/web && PARFOCAL_E2E_PORT=5207 pnpm exec playwright test $SPECS --workers=4 --retries=1 --reporter=line
}
database() {
  [ -z "$TESTS" ] && return 0
  local rest="${TESTS/apps\/api\/tests\/test_permissions.py/}" matrix=0 code=0
  if [ "$rest" != "$TESTS" ]; then
    uv run --no-sync pytest -q -m "db and not budget" -n 5 --dist load apps/api/tests/test_permissions.py >"$LOGS/matrix.log" 2>&1 &
    matrix=$!
  fi
  if [ -n "${rest//[[:space:]]/}" ]; then
    uv run --no-sync pytest -q -m "db and not budget" -n 4 --dist loadfile $rest || code=1
  fi
  if [ "$matrix" -ne 0 ]; then
    wait "$matrix" || code=1
    grep -E "^(FAILED|ERROR)| in [0-9.]+s" "$LOGS/matrix.log"
  fi
  return $code
}
part() {
  (
    "$1"
  ) >"$LOGS/$1.log" 2>&1
  local code=$?
  say "$1 exit $code"
  [ $code -eq 0 ] && echo "$COMMIT" >"$PASSED/$1"
  if [ $code -ne 0 ]; then
    grep -E "^(FAILED|ERROR)|^ +[0-9]+\) |✖ |error TS|FAILED|over the limit" "$LOGS/$1.log" | sort -u | head -15 | cut -c1-200
  fi
  return $code
}
FAILED=0
part verify & V=$!
part database & D=$!
if grep -q test_permissions.py <<<"$TESTS"; then
  wait "$V" || FAILED=1
  part browser & B=$!
  for job in $B $D; do wait "$job" || FAILED=1; done
else
  part browser & B=$!
  for job in $V $B $D; do wait "$job" || FAILED=1; done
fi
[ $FAILED -eq 0 ] || { say "STOP not released"; exit 1; }
grep -hE "^ +[0-9]+ (passed|flaky|skipped)" "$LOGS/browser.log" | xargs
tail -1 "$LOGS/database.log"
[ "${2:-}" = "--check-only" ] && { say "CHECKED $COMMIT"; exit 0; }

[ "$(git rev-parse HEAD)" = "$COMMIT" ] || { say "STOP the lead worktree moved"; exit 1; }
git fetch -q origin
git merge-base --is-ancestor origin/main "$COMMIT" || { say "STOP origin/main moved"; exit 1; }
CLONE="$(mktemp -d -t parfocal-release)"
trap 'rm -rf "$CLONE"' EXIT
git clone -q --shared --no-checkout "$MAIN" "$CLONE" || exit 1
cd "$CLONE" || exit 1
git remote set-url origin "$(git -C "$MAIN" remote get-url origin)"
git config user.name "$(git -C "$MAIN" config user.name)"
git config user.email "$(git -C "$MAIN" config user.email)"
git fetch -q --tags origin
git checkout -q -B main "$COMMIT"
pnpm install --frozen-lockfile --prefer-offline --ignore-scripts >"$LOGS/clone-install.log" 2>&1 || { say "STOP pnpm install failed in the release clone"; exit 1; }
git push -q origin main 2>&1 | grep -iE "error|reject" && { say "STOP the push failed"; exit 1; }
git fetch -q origin
node scripts/release.ts >"$LOGS/release.log" 2>&1 || { say "STOP the release script failed"; tail -5 "$LOGS/release.log"; exit 1; }
NEW="$(git describe --tags --abbrev=0)"
[ "$NEW" != "$TAG" ] || { say "STOP no new tag"; exit 1; }
git push -q --follow-tags origin main 2>&1 | grep -iE "error|reject" && { say "STOP the push failed"; exit 1; }
gh run list --workflow ci.yml --branch main --commit "$COMMIT" --json databaseId,status -q '.[] | select(.status != "completed") | .databaseId' 2>/dev/null |
  while read -r doubled; do gh run cancel "$doubled" >/dev/null 2>&1 || true; done
say "pushed $NEW, ci runs every test now"
bash scripts/lead/deploy.sh "$NEW" 2>&1 | tail -3
say "done"
