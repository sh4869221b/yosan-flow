#!/usr/bin/env bash
set -euo pipefail
mkdir -p .tmp-container-e2e
measure() {
  local stage=$1 start end status
  shift
  start=$(date +%s%3N)
  if "$@"; then status=0; else status=$?; fi
  end=$(date +%s%3N)
  printf '{"stage":"%s","startedAt":%s,"completedAt":%s,"status":%s}\n' "$stage" "$start" "$end" "$status" > ".tmp-container-e2e/$stage-timing.json"
  return "$status"
}
store=/pnpm-store
if [[ ${E2E_LINUX_RUNNER:-} == 1 ]]; then
  started=$(date +%s%3N)
  record_total() {
    local status=$?
    printf '{"stage":"total","startedAt":%s,"completedAt":%s,"status":%s}\n' "$started" "$(date +%s%3N)" "$status" > .tmp-container-e2e/total-timing.json
  }
  trap record_total EXIT
  node scripts/e2e-container-config.ts > .tmp-container-e2e/config.json
  store="$PWD/.tmp-container-store"
  prepare_fonts() {
    local pin=tooling/ci/container/font.json deb
    node scripts/e2e-font.ts || return 1
    deb=".tmp-container-fonts/$(jq -r .sha256 "$pin").deb"
    test "$(dpkg-deb -f "$deb" Package)" = "$(jq -r .package "$pin")" || return 1
    test "$(dpkg-deb -f "$deb" Version)" = "$(jq -r .version "$pin")" || return 1
    dpkg-deb -x "$deb" .tmp-container-e2e/fonts || return 1
    sed 's|<dir>/usr/share/fonts/opentype/noto|<dir prefix="relative">fonts/usr/share/fonts/opentype/noto|' \
      tooling/ci/container/fonts.conf > "$FONTCONFIG_FILE"
  }
  printf '{"runtime":"linux","locale":"%s","timezone":"%s"}\n' "$LANG" "$TZ" > .tmp-container-e2e/runner.json
  measure fonts prepare_fonts
fi
measure tools node scripts/e2e-container-prepare.ts
export PATH="$PWD/.tmp-container-e2e/pnpm:$PATH"
measure dependencies pnpm install --frozen-lockfile --store-dir "$store"
if [[ ${E2E_LINUX_RUNNER:-} == 1 ]]; then
  measure browser pnpm exec playwright install --only-shell chromium
fi
measure smoke node scripts/e2e-container-smoke.ts
if [[ ${GITHUB_ACTIONS:-} == true ]]; then
  measure build node scripts/e2e-build.ts build
  export YOSAN_FLOW_E2E_PREBUILT=1
fi
measure tests pnpm run test:e2e:worker "$@" --workers=1
