#!/usr/bin/env bash
# Use a disposable checkout on a Linux runner. Keep credentials out of the build.
set -euo pipefail
state="$PWD/.tmp-container-e2e"
mkdir -p "$state/home"
environment=()
for key in CI GITHUB_ACTIONS GITHUB_SHA GITHUB_RUN_ID GITHUB_RUN_ATTEMPT GITHUB_JOB HTTP_PROXY HTTPS_PROXY NO_PROXY NODE_EXTRA_CA_CERTS; do
  if [[ -v $key ]]; then environment+=("$key=${!key}"); fi
done
if [[ -n ${HTTP_PROXY:-} || -n ${HTTPS_PROXY:-} ]]; then
  environment+=(NODE_USE_ENV_PROXY=1)
fi
exec env -i "${environment[@]}" PATH="$PATH" HOME="$state/home" LANG=C.UTF-8 TZ=UTC E2E_LINUX_RUNNER=1 \
  PLAYWRIGHT_BROWSERS_PATH="$state/browsers" FONTCONFIG_FILE="$state/fonts.conf" \
  bash scripts/e2e-container-inner.sh "$@"
