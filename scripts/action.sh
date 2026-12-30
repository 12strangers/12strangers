#!/usr/bin/env bash
# Used by action.yml. Turns the inputs into arguments and writes the job summary.
set -euo pipefail

arguments=()
# A value never becomes an option, even when it starts with a dash.
add() { if [ -n "$2" ]; then arguments+=("--$1=$2"); fi; }

add only "${INPUT_ONLY:-}"
add skip "${INPUT_SKIP:-}"
add ignore "${INPUT_IGNORE:-}"
add fail-on "${INPUT_FAIL_ON:-}"
add baseline "${INPUT_BASELINE:-}"
add wait "${INPUT_WAIT:-}"
add config "${INPUT_CONFIG:-}"
out="${INPUT_OUT:-12strangers-report}"
add out "$out"
arguments+=(--format=markdown)

addresses=()
while IFS= read -r line; do
  line="${line#"${line%%[![:space:]]*}"}"
  line="${line%"${line##*[![:space:]]}"}"
  if [ -n "$line" ]; then addresses+=("$line"); fi
done <<<"${INPUT_URL:-}"
if [ "${#addresses[@]}" -eq 0 ]; then
  echo "::error::Set the input url to at least one address or folder."
  exit 2
fi

# Everything in the report folder that is older than this file is from another run.
# Some systems only know the second, so a summary with the same time is from this run.
start="$(mktemp)"

code=0
node "$ACTION_PATH/src/cli/main.ts" "${arguments[@]}" -- "${addresses[@]}" || code=$?

case "$code" in
  0) result=fine ;;
  1) result=findings ;;
  *) result=untested ;;
esac
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  # A folder name with a line break could smuggle in a second output.
  printf 'report=%s\nresult=%s\n' "$(printf '%s' "$out" | tr -d '\r\n')" "$result" >>"$GITHUB_OUTPUT"
fi
if [ "${INPUT_SUMMARY:-true}" = "true" ] && [ -n "${GITHUB_STEP_SUMMARY:-}" ] && [ -f "$out/summary.md" ] && [ ! "$out/summary.md" -ot "$start" ]; then
  cat "$out/summary.md" >>"$GITHUB_STEP_SUMMARY"
fi
rm -f "$start"
exit "$code"
