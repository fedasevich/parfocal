#!/usr/bin/env bash
set -euo pipefail

WANTED="1.9.0"
PINNED="$HOME/.local/share/parfocal-tools/betterleaks-$WANTED/betterleaks"

for candidate in "$PINNED" "$(command -v betterleaks || true)"; do
  if [ -x "$candidate" ] && "$candidate" --version 2>/dev/null | grep -qF "$WANTED"; then
    exec "$candidate" "$@"
  fi
done

echo "The secret scan needs betterleaks $WANTED. Unpack its GitHub release into $(dirname "$PINNED")." >&2
exit 1
