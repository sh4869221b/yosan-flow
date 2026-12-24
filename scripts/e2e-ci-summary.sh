#!/usr/bin/env bash
# Both Actions workflows use this collector; its summary is informational.
set -euo pipefail

case "${1:-}" in
  "E2E tests"|"Playwright E2E") job_prefix="$1" ;;
  *) echo "Invalid E2E job name prefix" >&2; exit 1 ;;
esac
if [[ ! ${E2E_SHARD_COUNT:-} =~ ^[1-9][0-9]*$ ]]; then
  echo "Invalid E2E_SHARD_COUNT" >&2
  exit 1
fi

mkdir -p .tmp-e2e-summary
summary_dir=$(mktemp -d .tmp-e2e-summary/attempt-XXXXXXXX)
gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/attempts/$GITHUB_RUN_ATTEMPT/jobs?per_page=100" > "$summary_dir/jobs.json"
summary_status=0
for ((shard=1; shard<=E2E_SHARD_COUNT; shard++)); do
  artifact_name="e2e-timing-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT-shard-$shard"
  if artifact_id=$(gh api --paginate "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/artifacts?per_page=100" --jq ".artifacts[] | select(.name == \"$artifact_name\") | .id"); then
    if [[ $artifact_id =~ ^[0-9]+$ ]]; then
      if ! gh run download "$GITHUB_RUN_ID" --repo "$GITHUB_REPOSITORY" --name "$artifact_name" --dir "$summary_dir/shard-$shard"; then
        summary_status=1
      fi
    elif [[ -n $artifact_id ]]; then
      echo "Invalid or ambiguous timing artifact: $artifact_name" >&2
      summary_status=1
    fi
  else
    summary_status=1
  fi
  if ! node scripts/e2e-summary.ts --report "$summary_dir/shard-$shard/test-results/results.json" --timing "$summary_dir/shard-$shard/.tmp-e2e-timing.json" --jobs "$summary_dir/jobs.json" --job-name "$job_prefix (shard $shard/$E2E_SHARD_COUNT)" | tee -a "$GITHUB_STEP_SUMMARY"; then
    summary_status=1
  fi
done
exit "$summary_status"
