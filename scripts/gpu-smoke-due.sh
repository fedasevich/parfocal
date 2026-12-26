#!/bin/bash
set -uo pipefail
HEAD_COMMIT="${1:-HEAD}"
PREVIOUS="$(git describe --tags --abbrev=0 "$HEAD_COMMIT^" 2>/dev/null)" || { echo 1; exit 0; }
CHANGED="$(git diff --name-only "$PREVIOUS" "$HEAD_COMMIT" -- \
  workers/ml/src workers/ml/pyproject.toml workers/deploy/locks \
  apps/api/src/parfocal_api/gpu_calls.py apps/api/src/parfocal_api/outline_types.py \
  apps/api/src/parfocal_api/slide_embeddings.py apps/api/src/parfocal_api/view_maps.py \
  packages/py-common/src/parfocal_common/view_embeddings.py \
  apps/web/smoke/best-outline.spec.ts apps/web/smoke/outline-typing.spec.ts \
  apps/web/smoke/view-map.spec.ts apps/web/smoke/typing.ts)" || { echo 1; exit 0; }
[ -n "$CHANGED" ] && echo 1 || echo 0
