# GitHub Actions

- Preserve the [CI classification rules](../../tooling/ci/README.md). `Quality checks` must always evaluate classification, every required job and both shard results. Accept two skipped shards only after successful classification with exactly `docs_only=true`. The timing summary is informational.
- Keep the CI and manual E2E workflows on the same [direct Ubuntu runner](../../tooling/ci/container-e2e.md), with separate jobs, local D1 state and artifacts per shard. Preserve full Git history for classification and migration checks.
- For [PR previews](../../tooling/ci/pr-preview.md), build eligible same-repository PRs read-only. Use default-branch control code for deployment. Keep deployment credentials out of the PR build and serialize deployment and cleanup per PR.

Check the affected workflow contracts in `tests/unit/fallow-ci-policy.test.ts`, `e2e-build.test.ts`, `pnpm-e2e.test.ts` or `pr-preview.test.ts`. See also [scripts](../../scripts/AGENTS.md).
