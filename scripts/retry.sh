#!/usr/bin/env bash
set -u
for try in 1 2 3; do
  "$@" && exit 0
  code=$?
  [ "$try" = 3 ] && exit "$code"
  echo "Try $try of 3 failed with exit code $code, again in $((try * ${RETRY_PAUSE:-15})) seconds" >&2
  sleep "$((try * ${RETRY_PAUSE:-15}))"
done
