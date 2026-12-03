#!/bin/bash
set -uo pipefail
TAG="${1:?usage: scripts/lead/deploy.sh vX.Y.Z}"
REPO=fedasevich/parfocal
cd "$(git rev-parse --show-toplevel)" || exit 1
git fetch -q origin --tags
git rev-parse -q --verify "refs/tags/$TAG" >/dev/null || { echo "NO TAG $TAG on origin"; exit 1; }

is_tag() { git rev-parse -q --verify "refs/tags/$1" >/dev/null; }

deploy_runs() {
  gh run list -R "$REPO" --workflow deploy.yml -L 30 --json databaseId,status,headBranch,event \
    --jq ".[] | select(.event == \"workflow_dispatch\") | $1"
}

open_runs() {
  deploy_runs 'select(.status != "completed") | "\(.databaseId) \(.status) \(.headBranch)"'
}

RUN=""
while read -r id status ref; do
  [ -n "$id" ] || continue
  if [ "$ref" = "$TAG" ]; then RUN="$id"; echo "REUSING run $id ($status) for $TAG"; continue; fi
  if ! is_tag "$ref"; then echo "LEAVING run $id ($status) on $ref, not a release tag"; continue; fi
  if git merge-base --is-ancestor "$TAG" "refs/tags/$ref"; then
    echo "NEWER $ref is already in run $id ($status), it ships $TAG too"; exit 0
  fi
  if [ "$status" = "in_progress" ]; then echo "QUEUING behind run $id, $ref is deploying now"; continue; fi
  gh run cancel -R "$REPO" "$id" >/dev/null && echo "CANCELLED run $id ($status) for older $ref, $TAG contains it"
done < <(open_runs)

if [ -z "$RUN" ]; then
  before="$(deploy_runs '.databaseId' | sort -n | tail -1)"
  gh workflow run deploy.yml -R "$REPO" --ref "$TAG" -f environment=production ${ALLOW_DESTRUCTIVE:+-f allow_destructive="$ALLOW_DESTRUCTIVE"} || exit 1
  for _ in $(seq 30); do
    RUN="$(deploy_runs "select(.headBranch == \"$TAG\" and .databaseId > ${before:-0}) | .databaseId" | sort -n | tail -1)"
    [ -n "$RUN" ] && break
    sleep 4
  done
  [ -n "$RUN" ] || { echo "DISPATCHED but no run found for $TAG"; exit 1; }
  echo "STARTED run $RUN for $TAG"
fi

approve() {
  gh api "repos/$REPO/actions/runs/$RUN/pending_deployments" --jq '.[].environment.id' 2>/dev/null |
    while read -r environment; do
      gh api -X POST "repos/$REPO/actions/runs/$RUN/pending_deployments" \
        -F "environment_ids[]=$environment" -f state=approved -f comment="scripts/lead/deploy.sh $TAG" >/dev/null &&
        echo "APPROVED environment $environment in run $RUN"
    done
}

while :; do
  state="$(gh run view -R "$REPO" "$RUN" --json status,conclusion --jq '"\(.status) \(.conclusion)"')"
  case "$state" in
    completed\ success) echo "DEPLOYED $TAG in run $RUN"; exit 0 ;;
    completed\ cancelled) echo "CANCELLED run $RUN, look for a newer deploy that superseded $TAG"; exit 1 ;;
    completed\ *) echo "FAILED run $RUN: $state"; exit 1 ;;
    waiting\ *) approve ;;
  esac
  sleep 15
done
