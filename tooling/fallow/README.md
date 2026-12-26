# Fallow quality gate and reviewed baseline (#352–#354)

## Adoption context and reproduction

The reviewed inventory is **not a clean bill of health**. The #354 CI gate rejects
new findings relative to this inventory; accepted findings remain visible in raw reports.
At #352, application
source was unchanged from [`aba727b`](https://github.com/sh4869221b/yosan-flow/commit/aba727b09bcb86e0262cccdf0e26d08fe2389097).
The original snapshot was taken on 2026-10-02 with #352's tooling configuration and
`tests/unit/fallow-config.test.ts`. Runtime/package-manager versions come from
`.node-version` and `package.json#packageManager`; dependencies come from the lockfile.
The original capture used **3.30.0**. Fallow's current exact pin is defined in
`package.json`, with the same three-day release-age policy and no exception.
Renovate can update the exact npm dependency.

```bash
pnpm install --frozen-lockfile
pnpm fallow                       # human combined report, including advisory targets
pnpm fallow:dead-code             # currently no findings
pnpm fallow:dupes                 # currently no clone groups
pnpm fallow:health                # currently no findings above threshold
pnpm fallow:ci                    # CI gate: zero new findings; every baseline entry matched
```

The raw-report scripts do not load baselines. Only `fallow:ci` explicitly loads the
three checked-in baselines; no script applies fixes. Keep ESLint and svelte-check:
their jobs answer different questions. The cleanup below belongs to
[#353](https://github.com/sh4869221b/yosan-flow/issues/353); the dedicated CI gate to
[#354](https://github.com/sh4869221b/yosan-flow/issues/354).

For machine-readable reports, synchronize first, then invoke the executable directly
so pnpm/SvelteKit output does not contaminate JSON. Keep stderr separate:

```bash
pnpm exec svelte-kit sync
mkdir -p .tmp-fallow
pnpm exec fallow dead-code --no-cache --format json --quiet --explain > .tmp-fallow/dead-code.json
pnpm exec fallow dupes --no-cache --format json --quiet --explain --no-fragments > .tmp-fallow/dupes.json
pnpm exec fallow health --no-cache --format json --quiet --explain > .tmp-fallow/health.json
pnpm exec fallow suppressions --format json --quiet
pnpm exec fallow list --entry-points --format json --quiet
pnpm exec fallow plugin-check --format json --quiet
```

Run each analysis even if the preceding command returns 1. In this pinned version,
dead-code/health and the human combined report return 1 for findings. The combined
JSON report returns 0 without a failure flag, as does dupes without a percentage
threshold. The format-dependent combined exit behavior is verified for 3.30.0. **Exit 0 alone never means no findings.**
Other exit statuses are tool/setup errors, not a baseline. Inspect `gate_outcomes`,
`workspace_diagnostics`, findings and stderr; never append `|| true` to claim a pass.

## Required CI gate (#354)

`pnpm fallow:ci` first runs `svelte-kit sync`, then `scripts/fallow-ci.ts` invokes the
installed executable for the **whole project**, not only changed files:

- Dead code: `--baseline tooling/fallow/dead-code.baseline.json`, `--fail-on-issues`
  and `--fail-on-parse-error`; the filtered `total_issues` must be zero.
- Duplication: `--baseline tooling/fallow/dupes.baseline.json`; the filtered
  `stats.clone_groups` must be zero. In the pinned version even `--fail-on-issues`
  returns 0 for new clones. The runner checks the JSON count explicitly instead of
  relying on that exit code or a percentage budget. Fragments are omitted.
- Health: `--baseline-mode identity --baseline tooling/fallow/health.baseline.json`,
  `--fail-on-issues` and `--fail-on-parse-error`; filtered `findings` must be empty.
  Raw health summary counts still include retained findings and are not the delta.
- All three use `--no-cache`, JSON output and `--fail-on-stale-baseline`. Every
  process must exit 0, the expected report must parse, and no workspace diagnostic
  may mark analysis as degraded. Every report must cover the whole project and
  pass the enforced native baseline gate. Dead code also uses the occurrence-match
  policy below.
  Missing/corrupt baselines, malformed output, missing binaries, process failures
  and timeouts fail closed. The runner attempts all three analyses even if one fails.

### OS-provided binaries (3.40.0)

Fallow 3.40.0 adds `unlisted-binaries`; `--fail-on-issues` also rejects these
warning-level findings. `.fallowrc.jsonc` requires at least this version and uses
`ignoreBinaries` for exactly `fc-match` and `sqlite3`, not patterns or a disabled
rule. They are OS tools rather than npm dependencies:

- `fc-match` comes from fontconfig in the official Playwright E2E container.
  `scripts/e2e-container-smoke.ts` checks the installed Japanese font with it.
- `sqlite3` must be available on PATH for the generated-SQL integration tests.
  The Ubuntu GitHub Actions runner provides it; local developers must install
  their OS's SQLite CLI before running those tests.

This exception does not install either tool or relax its runtime checks. Unknown
commands, including near-name variants, remain findings and fail the CI gate.
The config fixture creates root `node_modules` so binary discovery actually runs;
positive and negative controls use the installed analyzer without executing the
fixture commands. No baseline entries or other rules are changed.

### Entry-aware dead-code contract (3.39.0)

Since [Fallow 3.39.0](https://github.com/fallow-rs/fallow/releases/tag/v3.39.0),
the native stale-baseline gate compares the saved and current analysis modes.
Our baseline records `scope_reasons: ["include-entry-exports"]`, matching the
whole-project entry-aware run. The report therefore has `change_scoped: false`,
no `scope_reasons`, and native `status: "pass", enforced: true` when every entry
matches. A stale entry produces `status: "fail"` and a nonzero exit. A
`--changed-since` run still reports `change_scoped: true` with
`scope_reasons: ["changed-since"]` and skips the native freshness gate; the
repository rejects that incomplete scope even if every saved occurrence matched.

The repository also separately requires **every saved dead-code occurrence to
be observed**. The baseline must use Fallow's canonical `identity: "dc1"` scheme,
which spends at most one saved occurrence per match. The runner checks the loaded
baseline's entry count against the report, requires `matched_entries ==
baseline_entries`, zero unmatched entries and zero new findings, and validates
nonnegative integer counts and their relationships. Legacy baselines are rejected:
their repeated findings can inflate matched counts without observing every identity.
The runner rejects scoped reports, including the `include-entry-exports` scoped
format emitted by earlier Fallow versions. Inconsistent fields and unrecognised
baselines also fail the gate.

The two previously reviewed dead-code findings were migrated to dc1 without adding
findings or occurrences. Duplication and health baselines are unchanged. A missing
match fails this repository policy and requires investigation; it does not establish
that the code was resolved, and never triggers automatic removal or regeneration.
Zero new findings plus every saved occurrence observed retains the entry-export
checks and prevents exemptions accumulating. It does not make native scoped
freshness conclusive, nor prove that Fallow discovers every possible defect.

PR and `main` push CI run this in the dedicated **Fallow** job. **Quality checks**
requires its success, as well as format/lint, check, unit, integration, build and both
E2E shards. Failure, cancellation or skipping of any required job cannot produce a
successful aggregate. The separate E2E timing summary remains unchanged.

The Fallow job checks out full Git history (`fetch-depth: 0`): default health analysis
includes churn/hotspots and marks shallow history as degraded, even when threshold
findings are empty. Fixture projects have independent Git histories so the unit job
can keep its existing shallow checkout. The job uses the repository Node/pnpm
versions, `pnpm install --frozen-lockfile`,
and the same pnpm download-store cache as the existing jobs. Fallow is an npm wrapper
around platform-specific optional binaries; do not install with `--no-optional`, copy
`node_modules` across operating systems/architectures or replace the lockfile pin
with `dlx`/`latest`. A clean frozen install on the current platform restores the
matching binary. No Fallow analysis cache is restored; every gate scan is fresh.

Read `.tmp-fallow-ci/{dead-code,dupes,health}.json` and matching `.stderr.txt` files
when a gate fails. CI uploads that ignored directory as
`fallow-<run-id>-<attempt>` for seven days even on failure (forced cancellation or
installation failure can prevent reports). The job has read-only repository access,
never posts comments, never edits source/baselines and never runs autofix.

Failure/review procedure:

1. Reproduce with a frozen install and `pnpm fallow:ci`. Inspect the failing JSON
   and stderr, then the corresponding raw command above. A dependency/setup/parse
   failure is not an accepted finding; repair the environment or investigate the parser.
2. Trace new findings to their callers/contracts and fix real defects. Do not delete
   required framework/API/test contracts based only on a syntactic finding. For a
   genuine exception, document the exact identity/rule, rationale and regression
   evidence in the same reviewed change, using the narrow policy below.
3. Inspect unmatched entries and establish why they no longer match before removing
   a resolved finding. In a scoped report, unmatched means unknown, not resolved.
   Inspect raw findings before any manual baseline refresh; no blanket rebaseline, new count allowance, threshold inflation or CI
   baseline regeneration is allowed. Retained clone groups and health identities
   keep their existing recorded reasons; the two facade findings were removed by
   the wrapper cleanup described below.
4. Re-run fixture tests and the full gate after config, baseline or analyzer changes.
   `tests/unit/fallow-ci.test.ts` runs the real executable against disposable projects:
   existing findings pass; new dead code, clones and health findings fail; unmatched
   occurrences, missing/legacy/mismatched baselines and degraded shallow history fail.
   Full-scope, changed-scope, entry-aware and duplicate-identity cases exercise the
   documented native verdict separately from the repository's occurrence policy. Policy tests execute the actual aggregate shell block with
   each required job failed, cancelled and skipped. Production source is never poisoned.

This is an identity-based regression gate, not proof of absence of all code problems.
Same-named/anonymous health functions in one file can share an identity, and growth
within an already accepted health category can remain hidden. Duplication identities
can move after source or analyzer changes. Review the raw reports and changed code
for those cases; do not claim measured coverage from static CRAP estimates.

### SvelteKit runtime migration

The Cloudflare runtime migration adds direct reset-endpoint guard coverage. The raw
health report no longer reports the estimated CRAP-high identity
`src/routes/api/__test/reset/+server.ts` / `POST`, so only that stale identity and its
matching file count were removed from the health baseline. This is an estimated
reachability change, not a claim of measured runtime coverage. No new findings,
threshold changes, analyzer upgrades, or bulk baseline refresh are included.

### Test boundary cleanup (2026-12-20)

Fallow 3.58.0 reports four clone groups, down from six at `d4d9c2d`.
Moving the repeated pair reads to the built Worker and observing the
browser's writes in `period-boundary-confirmation-adversarial-scenarios.ts`
resolved `dup:04d44436:2` and `dup:59ed6270:2`. The GET-recovery callback
in `period-boundary-confirmation-recovery-scenarios.ts` dropped below the
moderate CRAP threshold (51 health findings to 50). Only these three stale
identities were removed. There are no new exclusions or threshold changes.

### Wrapper and test cleanup

The unused `LinkedPeriodBoundaryInvariantError` facade re-export was removed;
its defining error class and repository invariants remain unchanged. The D1 fake
factory now lives directly in `tests/integration/helpers/period-d1-fake.ts`, and
its options type remains local instead of being re-exported without consumers.
Fresh whole-project reports confirm both accepted dead-code occurrences are gone,
so only those two identities were removed from the dead-code baseline. No new
findings, exclusions, thresholds, or blanket baseline refresh were accepted.

Single-use integration and E2E scenario registration functions were removed.
The existing test entries import the scenario modules for registration directly;
their assertions and the analyzer's file-discovery scope remain unchanged.

The follow-up cleanup shares the in-memory history ordering implementation.
Whole-project raw duplication reports retain the same ten other clone groups;
only the resolved history-ordering group and its two fingerprint entries were
removed from the duplication baseline. Same-timestamp ascending insertion order
and descending reverse-insertion order remain covered by repository/API tests.

### Renovate and analyzer upgrades

Fallow stays an exact npm devDependency. The npm manager updates `package.json` and
`pnpm-lock.yaml` together; the Fallow-specific `rangeStrategy: pin` preserves the
exact version. The existing `security:minimumReleaseAgeNpm` preset and pnpm's
`minimumReleaseAge: 4320` still enforce three days, including optional platform
packages. Major updates keep Dependency Dashboard approval. No age exclusion or
separate action/binary version is introduced.

Renovate PRs must pass the same fixtures and gate. If an update changes JSON contracts,
detection or baseline identities, inspect every delta and update the runner/docs as
needed; never refresh baselines automatically or waive failures for a bot PR.

### 3.33.0 duplication identity migration (#536, 2026-10-13)

On source revision `559f6608ec9334d4c57c1646957f3ff7d099f96d`, fresh
3.32.0 and 3.33.0 raw scans using the same configuration both report schema 10,
177 files, 21,169 lines, 92,888 tokens, ten groups and twenty instances
(216 duplicated lines / 577 duplicated tokens). Every group's complete data
matches except its normalized fingerprint: file paths, start/end lines and
columns, token/line counts and instance membership are identical. The 3.32.0
baseline gate matches all ten previously reviewed entries with zero new/stale
entries, establishing the retained inventory before migration.

[Upstream issue #3290](https://github.com/fallow-rs/fallow/issues/3290) and
[the fix](https://github.com/fallow-rs/fallow/commit/d98b6789a6d30ddd51347a71916117a2c02a812d)
replace empty fragment token sequences with lexical fallback tokens. Nine groups
previously shared the `c77b3abb6f87acd9-rN` bucket. The Svelte/CSS group changes
from `c7273d1e` to `6c87f7b4`; its unchanged instances are
`PeriodBoundaryConfirmationDialog.svelte:96-105` and `dialog-surface.css:10-19`.
The internal tokenizer path for that mixed group was not instrumented; the
migration relies on the measured identity of its full group data and source
contents, rather than assuming both instances used the empty-token path.

Only after this comparison, `fallow dupes --no-cache --no-fragments
--save-baseline tooling/fallow/dupes.baseline.json` saved the ten retained groups.
Native saving also updates legacy location/raw fingerprint fields to the current
source positions, including the earlier shared CSS move. All existing exception
reasons remain applicable. No new clone was accepted, and dead-code/health
baselines, thresholds, exclusions and gate policy are unchanged. The migrated
native comparison requires `matched_entries == baseline_entries == 10`, zero
new/stale entries, and an enforced passing stale-baseline gate.

### 3.41.0 duplication span migration (#668, 2026-11-11)

Fresh 3.40.0 and 3.41.0 scans on the same source revision
`f587c58c784922d32096391c6d5e715a1e112d15`, with the unchanged configuration,
`--no-cache --no-fragments --format json --quiet --explain`, both analyze
200 files, 22,426 lines and 99,414 tokens. Both find nine groups, eighteen
instances and 523 duplicated tokens. The 3.40.0 gate matches all nine saved
entries with no new or stale entries. With the original baseline, 3.41.0
matches five and reports four stale entries plus four new groups.

The [3.41.0 release notes](https://github.com/fallow-rs/fallow/releases/tag/v3.41.0)
describe the correction from statement/block-wide token spans to the tokens'
actual source spans. Each of the four changed groups maps one-to-one to the
same two source instances and retains its token count. Every new span lies
within its old span; the other five groups' complete raw data is unchanged.
Reviewing the narrower source ranges preserves the existing D03, D04, D09 and
D10 reasons below. No application or test source changed in this comparison.

| Existing group | Normalized fingerprint (3.40.0 → 3.41.0) | Tokens | Reviewed span correction                                                                                                                       |
| -------------- | ---------------------------------------- | -----: | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| D03            | `85b2391e` → `322ed3bf`                  |     60 | Both add/overwrite routes end at 58:12, previously 63:2 / 65:2. Distinct handlers and telemetry remain.                                        |
| D04            | `d351ac3d` → `e8f46f45`                  |     63 | Adversarial assertion starts at 68:14, previously 65:4; helper starts at 179:34, previously 179:2. Scenario-specific successor budgets remain. |
| D09            | `b983a000` → `951d5d20`                  |     54 | Adversarial flows end at 102:11 / 202:11, previously 102:44 / 202:39. Each retains its wait-before-mutation ordering.                          |
| D10            | `e99d0288` → `8db79862`                  |     54 | Budget/range focus blocks start at 93:59 / 156:24, previously 93:10 / 154:8. Their different ownership and proposal guards remain.             |

Duplicated lines decrease from 196 to 179 (0.874% to 0.798%) due to the span
correction, not a source cleanup. After reviewing all nine groups, a native
3.41.0 baseline was saved to an ignored temporary file. Only the four changed
groups' location, raw fingerprint and normalized fingerprint entries were
copied into the committed baseline; the other five entries are unchanged.
The migrated comparison must match all nine entries, with zero new/stale
entries and both native duplication/freshness gates enforced and passing.
Dead-code/health baselines, discovery, thresholds, suppressions and CI policy
remain unchanged. The existing installed-binary fixture tests still require
new clones and stale entries to fail; this is not a blanket baseline refresh.

### Shared dialog styles (#581, 2026-10-29)

The theme/reset migration from `6c2e13d` gives the boundary confirmation and
day-entry/settings dialogs one surface and desktop positioning owner in
`src/lib/components/dialog-surface.css`. Their widths, stacking and mobile
centered-dialog/bottom-sheet layouts remain separate. This resolves D08 rather
than accepting its changed token fingerprint. Only that location entry and its
two fingerprints were removed; nine reviewed duplication entries remain.
Native control defaults now belong to Preflight, and the two period-settings
forms share their action styles. No new duplication allowance, suppression,
threshold or analyzer change is introduced.

## Discovery and exception policy

- Built-in plugins discover SvelteKit `+page`, `+layout`, `+server`, hooks, matchers,
  `src/app.d.ts` and framework configuration. `#lib` is resolved through package subpath imports; route `$types` are resolved
  after `svelte-kit sync`. Do not turn every file under `src/` or routes into an entry.
- `includeEntryExports: true` retains framework convention exports while reporting
  accidental extra exports. The local plugin records only three additional `default`
  export contracts: Drizzle config, Playwright config and Playwright global setup.
  `scripts/e2e-summary.ts` is invoked by Actions, and `scripts/e2e-timing.ts` by
  Playwright/its server command. `scripts/e2e-container-config.ts`, `scripts/e2e-container-prepare.ts` and
  `scripts/e2e-container-smoke.ts` are invoked by the container
  preparation shell script. These are explicit support roots, not runtime roots.
- Vitest and Playwright discover tests. Their helpers, fixtures, injected handlers and
  test-only dependencies remain in the graph; `production` is false. No tests-wide
  ignore or complexity exemption is added. Built-in duplication discovery is retained
  (its tokenized corpus differs from health/dead-code); no custom test exclusion exists.
- `.svelte-kit`, `.cloudflare`, `.wrangler`, `.tmp-*` and Playwright reports/results
  are excluded. This covers generated Worker types in `.cloudflare/types`.
  The authored `src/app.d.ts` and D1 type/schema files remain analyzed.
- `src/lib/server/db/schema.ts` is the canonical schema and stays in the graph
  alongside `drizzle.config.ts`. Legacy and generated `migrations/*.sql` are outside
  Fallow's JS/TS analysis; a zero finding count says nothing about SQL validity or
  migration drift.
- No rule is disabled/downgraded, no global member/export/dependency allowlist exists,
  and no baseline is silently used as a suppression. Boundary rules and custom rule
  packs are **not configured/not measured**; their reported zeroes are not proof of
  architectural/policy compliance. Existing architecture tests remain authoritative.
- Add an exception only after tracing its caller/contract. Prefer an exact file/export
  or a single-line, named-rule comment with a reason and regression evidence. Never
  delete an API, test port, dynamic property or required framework export solely from
  a syntactic report. Keep false positives distinct from accepted design repetition.
- Review exception validity and baseline identity whenever Fallow/config changes.
  Avoid whole-file suppressions, rule disabling, threshold inflation, automatic fixes,
  or baseline re-saving merely to make a failing result disappear.

The three original `fallow-config.test.ts` fixture checks prove route/test reachability
and unused sentinels,
only the declared tooling defaults are exempt, and exact generated declarations are
excluded while authored declarations still produce unresolved-import findings. These
check discovery behavior, **not repository finding counts**. The required cleanup
gate runs separately in the Fallow job; the newer CI fixtures exercise its rejection paths.

## Reviewed cleanup snapshot (#353, 2026-10-02)

The native baseline files now describe the focused cleanup built from main
[`0cacc8c`](https://github.com/sh4869221b/yosan-flow/commit/0cacc8cae8c149a7d67efaa9714af53578150264).
The historical tables below retain the #352 decisions so each change can be traced.
No tool version, discovery configuration, threshold, dependency, workflow or CI gate
was changed. No runtime API/error code, component prop, test-fake facade, mutation
ownership check, focus guard, or product wording was removed.

| Analysis                             | #352                                | After #353                                             |
| ------------------------------------ | ----------------------------------- | ------------------------------------------------------ |
| Dead code                            | 11                                  | 2 retained facade-contract findings                    |
| Duplication                          | 14 groups / 28 instances, 301 lines | 11 groups / 22 instances, 234 lines (1.177%)           |
| Actual cyclomatic/cognitive breaches | 14                                  | 1 retained H4 SQL-fake dispatcher                      |
| Health threshold findings            | 63                                  | 57: the H4 dispatcher plus 56 CRAP-only estimates      |
| Inline suppression markers           | 3, all lacking reasons              | 5 exact class-member markers, all reasoned, none stale |

Resolved work, mapped to the original inventory:

- All seven dead-code **fix** entries are resolved. Six declarations became local;
  only the uncalled `updatePeriodRangeInput` helper was deleted after another
  source/test reference search. The `PeriodRangeField` type remains used by inputs.
- D07 now reuses `daily-entry.assertValidDate` from the budget-period helpers.
  Both domain entry points retain identical invalid-date messages, native year
  handling, leap-date validity and next-day rollover. `domain-date-parity.test.ts`
  checks both callers, invalid period bounds and leap/year transitions.
- D11 shares only feedback colors and responsive action layout in
  `period-settings-form.css`. The two forms opt in via an exact class; direct-child
  selectors avoid changing nested range-picker styles. Existing desktop/mobile
  keyboard scenarios now also assert computed action layout and feedback colors.
- All 13 H1 cyclomatic/cognitive breaches are below the unchanged thresholds.
  Coherent Svelte blocks became local snippets, preserving DOM, scoped CSS, keyed
  boundaries, bindings and callbacks. Named form projections separate validation
  visibility and button availability from markup. History publication/retention,
  settings adoption, confirmation outcomes and focus-target choice were split at
  their existing responsibility boundaries. Queue/finalizer placement, revision
  checks, deferred focus validation and deletion settlement ordering are retained.
- D13's overlapping focus clone no longer meets the token threshold after extracting
  range validation's focus-target choice; its ownership guards remain. D10 remains
  visible. No additional contract cleanup was inferred from this incidental delta.

The two dynamic `code` false positives now have exact `unused-class-member`
markers. The three pre-existing day-entry markers remain necessary and gained
inline reasons. Actual error-instance tests pass these five classes through the
computed-property API mapper, without adding artificial static `.code` reads.
There were no obsolete markers to remove. No file-wide, duplication, health,
export or type suppression was added: retaining the reviewed raw exceptions avoids
hiding a future real complexity or contract change at the same location.

Remaining findings are intentional review work, not newly accepted defects:

- The two facade exports retain their **contract-required** classification. Their
  public/test contracts have not been narrowed merely to obtain zero dead code.
- Duplication is exactly the prior D01–D06, D08–D10, D12 and D14 groups. Their
  prior legitimate-exception/contract-required reasons still apply. No new group
  was admitted; opaque fingerprint suffixes shifted when three groups disappeared.
- Eight health identities disappeared (seven templates and settings `adopt`).
  Five original H1 locations now produce only CRAP estimates. Their separated
  responsibilities also introduce two named CRAP-only identities:
  `DashboardWorkspace.restoreCreatedFocus` (CC 17 / Cog 8, estimated CRAP 306)
  and `PeriodRangeForm.submissionFocusTarget` (7 / 7, estimated CRAP 56).
  Anonymous identities in those files still require location-level review.
  These are existing branches relocated without changing behavior, not measured
  coverage regressions. The original H2/H3/H4 reasoning remains in force. H1's
  actual complexity defect is resolved; CRAP-only evidence is **contract-required**.

At the #353 snapshot, `pnpm fallow` remained outside CI and exited 1 with retained findings in
human format. The same combined analysis with `--format json --quiet` exits 0,
reporting failed but unenforced gates. This corrects #352's overly broad combined
exit-0 description; do not infer cleanliness from that JSON status. Raw `dead-code`
and `health` still exit 1 for the retained findings; `dupes` exits 0.
All three explicit baseline comparisons succeed after review, with no new or stale
entries. This does not make a zero-finding or measured-coverage claim; #354 uses the explicit
enforcement policy above. The raw findings and identities are checked
again after build so generated output cannot silently change the inventory.

Verification uses format, warning-strict lint/check, all unit/integration suites,
build, and the full hosted Playwright shards. The refactor also retains the existing
controller interruption/stale/offscreen race suites and browser keyboard, mobile,
confirmation, create-recovery, history-edit/delete and modal-return scenarios.
Local Wrangler startup is unavailable in the restricted execution environment
(`os.networkInterfaces` / `uv_interface_addresses` returns EPERM); hosted E2E is
required before reporting browser verification complete. See the cleanup PR's
exact-head checks for final outcomes. Server/API coverage is separately observable
with `pnpm test:coverage`, but it is not input to these static Fallow CRAP estimates.

## Historical #352 captured results

The following tables are the **pre-cleanup** inventory, not today's unresolved fix
list. The native JSON baselines reflect the reviewed #353 snapshot above.

| Analysis                    | Result                                                                                   |
| --------------------------- | ---------------------------------------------------------------------------------------- |
| Dead code                   | 11 findings: 6 unused exports, 3 unused type exports, 2 class members                    |
| Dependencies/imports/cycles | 0 dependency findings, unresolved imports, duplicate exports, cycles, stale suppressions |
| Duplication                 | 14 groups / 28 instances, 301 duplicated lines of 19,792, 1.521%                         |
| Health thresholds           | 63 functions: 14 exceed cyclomatic/cognitive limits; 49 are CRAP-only                    |
| Health coverage evidence    | Static estimates only; no measured coverage input                                        |
| Suppressions                | 3 existing single-line markers, 0 stale, 3 without inline reasons                        |

Defaults are retained: cyclomatic >20, cognitive >15, CRAP >=30, unit-size 60;
duplication mild mode, >=50 tokens / >=5 lines / >=2 occurrences, no percentage gate.
CRAP uses estimated coverage, not a measured test percentage or production usage.
The 207 `large_functions` and hotspot/target/file-score sections are supplemental
advisories, not additional threshold findings in the 63-function inventory. Their
provisional classification is **contract-required**: inspect the actual function
boundary before acting (test registration callbacks and Svelte template `line_count`
can cover large surrounding regions). No size/churn-based cleanup is authorized by
this baseline. Re-run `health` for those location-level advisories; none is suppressed.

Before the project config, the two generated Worker declarations alone added a
15,111-line clone pair and an unresolved `.svelte-kit/cloudflare/_worker` import.
Those are generated-file **false positives**, resolved by exact file exclusions.
Checking entry exports additionally exposed the test-fake type re-export below;
three config/setup defaults are **legitimate exceptions** modeled by the local plugin.

Classification meanings:

- **fix**: valid, bounded cleanup for #353; keep behavior and run affected tests
- **legitimate exception**: intentional contract/repetition with evidence; preserve it
- **false positive**: tool cannot see a real use; preserve it, add only narrow evidence-backed suppression if needed
- **contract-required**: retain until a contract or measured-evidence decision is made; not a deletion/refactor instruction

## Dead-code inventory (all 11)

| Location / symbol                                                                                        | Classification    | Evidence and next step                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/components/calendar/calendar-grid.ts:48` / `buildMonthLabel`                                    | fix               | Used inside `buildMonths` in the same file; remove only the unused export, retain the formatter and calendar-grid tests.                                                             |
| `src/lib/components/period-range-state.ts:59` / `updatePeriodRangeInput`                                 | fix               | No caller in source/tests; remove the unused helper after a fresh trace. Preserve the other range conversion/validation helpers and their tests.                                     |
| `src/lib/server/db/budget-period-repository.ts:3` / `LinkedPeriodBoundaryInvariantError`                 | contract-required | Unused facade re-export, but the error remains used via budget-period-types. Decide the repository facade contract before removing only the re-export; never delete the error class. |
| `src/lib/server/observability/schema.ts:3` / `OPERATIONS`                                                | fix               | Local runtime allowlist and exported Operation type still use it. Remove only export; preserve observability schema/allowlist tests.                                                 |
| `src/lib/server/services/period-update/period-update-types.ts:50` / `PERIOD_MULTIPLE_SUCCESSORS_ERROR`   | fix               | Used by the adjacent error class; remove only export, not its code/message or mapping.                                                                                               |
| `src/lib/server/validation/period-update.ts:125` / `parsePeriodBoundaryUpdateProposal`                   | fix               | Called by parsePeriodUpdateRequest in this file. Remove only export; preserve strict confirmation parsing tests.                                                                     |
| `src/lib/dashboard/period-summary-request-tracker.ts:3` / `PeriodSummaryRequest`                         | fix               | Locally used by the request tracker; remove only type export, preserving returned shapes and request ownership.                                                                      |
| `src/lib/dashboard/period-update-confirmation-state.svelte.ts:28` / `ConfirmationRecovery`               | fix               | Locally used recovery state and method signatures; remove only type export, preserving recovery identity and lifecycle.                                                              |
| `tests/integration/helpers/period-d1-fake.ts:3` / `PeriodAwareD1FakeOptions`                             | contract-required | Type re-export on the documented test-fake facade. Decide the fixture import contract before narrowing this entry; the factory options themselves remain required.                   |
| `src/lib/server/services/period-update/period-update-types.ts:61` / `PeriodMultipleSuccessorsError.code` | false positive    | Read dynamically through readStringProperty(error, "code") in src/lib/server/effect/result.ts; integration validation cases assert PERIOD_MULTIPLE_SUCCESSORS. Keep this field.      |
| `src/lib/server/services/period-update/period-update-types.ts:70` / `PeriodUpdateConflictError.code`     | false positive    | Same dynamic API mapping; conflict/persistence integration tests assert PERIOD_UPDATE_CONFLICT and status 409. Keep this field.                                                      |

The two dynamic `code` false positives remain visible in the raw report; #352 adds
no source suppressions. #353 should retain the API and attach narrow reasons/tests,
not accept Fallow's remove-member suggestion. `--trace file:export` and source/test
search were used for export review; syntactic reachability does not prove an
externally consumed contract is removable.

### Existing suppression inventory

All three are `fallow-ignore-next-line unused-class-member` on `code` in
`src/lib/server/services/day-entry-service.ts`: `PeriodNotFoundError` (67),
`DateOutOfPeriodError` (77), `HistoryNotFoundError` (87). Classification:
**legitimate exception** to syntactic member analysis. `effect/result.ts` reads
`code` by computed property and maps these to stable API responses;
`tests/unit/api-error-response.test.ts` and day-entry integration suites cover the
mapping/route behavior. None is stale in 3.30.0. They predate this PR and lack inline
reasons; #353 should add the dynamic-API rationale beside each exact marker. Do not
replace them with a global `code` allowlist, and do not delete the fields.

## Duplication inventory (all 14 groups)

Locations, rather than opaque fingerprints alone, identify each reviewed group.
Token similarity is not proof that two bodies have the same behavior.

| ID  | Locations                                                                                                                                                              | Classification       | Evidence and next step                                                                                                                                                                        |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D01 | `src/lib/server/db/daily-history-in-memory-repository.ts:46-53`<br>`src/lib/server/db/daily-history-in-memory-repository.ts:62-69`                                     | legitimate exception | Newest-first display versus oldest-first replay deliberately reverses both timestamp and insertion-index ordering. Preserve same-timestamp tests.                                             |
| D02 | `tests/integration/helpers/period-d1-fake-modules/daily-operation-history-sql.ts:37-47`<br>`tests/integration/helpers/period-d1-fake-modules/daily-total-sql.ts:28-38` | legitimate exception | Independent SQL fake dispatchers for history and totals enforce the same period/range predicate on different tables. Keep each SQL-shape/argument contract explicit.                          |
| D03 | `src/routes/api/periods/[periodId]/days/[date]/add/+server.ts:34-62`<br>`src/routes/api/periods/[periodId]/days/[date]/overwrite/+server.ts:34-62`                     | contract-required    | Add POST and overwrite PUT share response plumbing but distinct service methods and telemetry operation names. A shared handler needs explicit method/mutation/error/span parity tests first. |
| D04 | `tests/e2e/period-boundary-confirmation-adversarial-scenarios.ts:63-74`<br>`tests/e2e/period-boundary-confirmation-helpers.ts:178-187`                                 | legitimate exception | The adversarial case expects externally changed successor budget 91,000; assertUnchangedPair expects the original budget. Reusing it unchanged would weaken the race assertion.               |
| D05 | `tests/e2e/period-boundary-confirmation-adversarial-scenarios.ts:66-73`<br>`tests/e2e/period-boundary-confirmation-adversarial-scenarios.ts:184-191`                   | legitimate exception | Adversarial assertions intentionally differ in successor budget or overridden endDate. Preserve each scenario-specific persisted-state assertion.                                             |
| D06 | `tests/integration/api/period-boundary-update-validation-scenarios.ts:116-123`<br>`tests/integration/api/period-boundary-update-validation-scenarios.ts:195-202`       | legitimate exception | Separate stale-confirmation scenarios assert the same conflict response and unchanged rows after different invalidating inputs. Keep both scenarios independently readable.                   |
| D07 | `src/lib/server/domain/budget-period.ts:4-10`<br>`src/lib/server/domain/daily-entry.ts:4-10`                                                                           | fix                  | Two domain date validators parse the same calendar parts. Consolidate the complete validator only after invalid/leap-date and error-message parity tests; preserve domain callers.            |
| D08 | `src/lib/components/dashboard/PeriodBoundaryConfirmationDialog.svelte:96-105`<br>`src/lib/components/day-entry-modal.css:10-19`                                        | contract-required    | Shared modal visual treatment spans scoped Svelte CSS and global modal CSS. Decide a scoped shared style contract and verify desktop/mobile/focus surfaces before extraction.                 |
| D09 | `tests/e2e/period-boundary-confirmation-adversarial-scenarios.ts:98-105`<br>`tests/e2e/period-boundary-confirmation-adversarial-scenarios.ts:170-177`                  | legitimate exception | Each adversarial browser flow installs its response wait before its own mutation. Preserve wait-before-action ordering and distinct response/status assertions.                               |
| D10 | `src/lib/components/dashboard/BudgetPeriodForm.svelte:81-92`<br>`src/lib/components/dashboard/PeriodRangeForm.svelte:113-129`                                          | contract-required    | Focus restoration has different proposalPending and visibility guards. Establish a shared focus lifecycle contract before deduplicating; retain stale-intent and interrupted-flow E2E tests.  |
| D11 | `src/lib/components/dashboard/BudgetPeriodForm.svelte:237-252`<br>`src/lib/components/dashboard/PeriodRangeForm.svelte:353-368`                                        | fix                  | Matching alert/status colors and responsive action layout can share narrowly scoped form styles. Verify both forms at desktop/mobile widths without broad global selectors.                   |
| D12 | `src/routes/api/periods/[periodId]/days/[date]/add/+server.ts:27-34`<br>`src/routes/api/periods/[periodId]/days/[date]/overwrite/+server.ts:27-34`                     | contract-required    | Shared route input parsing belongs to distinct add/overwrite commands. Review together with the larger route clone, preserving handler factories and API error/telemetry behavior.            |
| D13 | `src/lib/components/dashboard/BudgetPeriodForm.svelte:71-81`<br>`src/lib/components/dashboard/PeriodRangeForm.svelte:102-115`                                          | contract-required    | Same focus-intent lifecycle as r11, with a range-confirmation pending guard. Review those two overlapping groups as one contract decision.                                                    |
| D14 | `tests/integration/api/period-boundary-update-validation-scenarios.ts:97-104`<br>`tests/integration/api/period-boundary-update-validation-scenarios.ts:200-207`        | legitimate exception | Repeated no-write assertions are the observable postcondition of different invalid/stale confirmation scenarios, not duplicate test cases.                                                    |

## Health threshold inventory (all 63 functions)

Reason codes keep the per-function inventory compact:

- **H1 / fix**: actual cyclomatic/cognitive threshold exceeded. Extract coherent units
  without dropping branches. For templates, preserve labels, selectors, responsive
  layout and focus; for controllers, preserve period/date/revision/session ownership,
  queued mutation ordering and Effect finalization. Run the affected unit race suites
  and browser workflows. CRAP accompanying H1 is still only an estimate.
- **H2 / contract-required**: CRAP-only finding in authored runtime code. Cyclomatic
  and cognitive values are within defaults. Obtain relevant measured branch coverage
  or establish missing behavior tests before calling this a refactor/coverage defect.
  Existing E2E or controller tests may exercise code the static estimate misses.
- **H3 / legitimate exception**: CRAP-only finding in a test's request dispatcher,
  row fixture, parser or scenario callback. These branches encode deliberately
  different test stimuli/assertions; no measured coverage of the test helper itself
  was supplied. Keep explicit scenario behavior, reassess if it becomes hard to maintain.
- **H4 / contract-required**: the D1 fake's mutation dispatcher has a real cognitive
  threshold finding, but mirrors SQL shapes, bind indexes, replay and no-history delete
  behavior. Specify parity/rollback assertions before splitting it; do not simplify away cases.

CC = cyclomatic, Cog = cognitive. All CRAP numbers below are **estimated**.

| Location                                                                                   | Function                  | CC / Cog / CRAP | Classification       | Reason |
| ------------------------------------------------------------------------------------------ | ------------------------- | --------------- | -------------------- | ------ |
| `src/lib/components/dashboard/PeriodRangeForm.svelte:175`                                  | `<template>`              | 47 / 37 / —     | fix                  | H1     |
| `src/lib/dashboard/history-mutation-lifecycle.ts:75`                                       | `outcome`                 | 27 / 22 / 184.5 | fix                  | H1     |
| `src/lib/components/dashboard/DashboardWorkspace.svelte:151`                               | `<arrow>`                 | 23 / 12 / 552.0 | fix                  | H1     |
| `src/lib/components/HistoryPanel.svelte:265`                                               | `<template>`              | 22 / 21 / —     | fix                  | H1     |
| `src/lib/components/dashboard/BudgetPeriodForm.svelte:111`                                 | `<template>`              | 22 / 19 / —     | fix                  | H1     |
| `src/lib/components/day-entry/HistoryRow.svelte:263`                                       | `<template>`              | 19 / 30 / —     | fix                  | H1     |
| `src/lib/dashboard/day-entry-mutation-lifecycle.ts:72`                                     | `outcome`                 | 18 / 14 / 88.0  | contract-required    | H2     |
| `src/lib/dashboard/period-settings-state.svelte.ts:174`                                    | `adopt`                   | 18 / 16 / 88.0  | fix                  | H1     |
| `src/lib/components/HistoryPanel.svelte:198`                                               | `removeHistory`           | 17 / 17 / 306.0 | fix                  | H1     |
| `src/lib/components/dashboard/DashboardWorkspace.svelte:197`                               | `<template>`              | 17 / 26 / —     | fix                  | H1     |
| `tests/integration/helpers/period-d1-fake-modules/daily-total-sql.ts:49`                   | `applyDailyTotalMutation` | 17 / 18 / —     | contract-required    | H4     |
| `src/lib/components/dashboard/PeriodRangeForm.svelte:84`                                   | `<arrow>`                 | 15 / 17 / 240.0 | fix                  | H1     |
| `src/lib/dashboard/period-controller-refresh-effect.ts:85`                                 | `<anonymous>`             | 15 / 10 / 63.6  | contract-required    | H2     |
| `src/lib/dashboard/period-controller-refresh-effect.ts:38`                                 | `<anonymous>`             | 14 / 15 / 56.3  | contract-required    | H2     |
| `tests/e2e/period-boundary-confirmation-helpers.ts:28`                                     | `parsePublicPeriod`       | 14 / 3 / 56.3   | legitimate exception | H3     |
| `tests/integration/helpers/period-d1-fake-modules/daily-operation-history-mutations.ts:99` | `tryApplyInsert`          | 14 / 14 / 56.3  | legitimate exception | H3     |
| `tests/unit/period-controller-operation-state.test.ts:80`                                  | `fetchMock`               | 14 / 14 / 56.3  | legitimate exception | H3     |
| `src/lib/dashboard/period-controller-confirm-effect.ts:77`                                 | `<anonymous>`             | 13 / 18 / 49.5  | fix                  | H1     |
| `src/lib/components/dashboard/BudgetPeriodForm.svelte:58`                                  | `<arrow>`                 | 12 / 14 / 156.0 | contract-required    | H2     |
| `src/lib/components/dashboard/CreatePeriodPanel.svelte:138`                                | `<template>`              | 12 / 21 / —     | fix                  | H1     |
| `src/lib/components/dashboard/PeriodRangeForm.svelte:109`                                  | `<arrow>`                 | 12 / 7 / 156.0  | contract-required    | H2     |
| `src/lib/dashboard/period-controller-update-effect.ts:152`                                 | `<anonymous>`             | 12 / 12 / 43.1  | contract-required    | H2     |
| `src/lib/dashboard/period-summary-revision.ts:66`                                          | `release`                 | 12 / 12 / 43.1  | contract-required    | H2     |
| `tests/unit/dashboard-history-period-return.test.ts:68`                                    | `fetchMock`               | 12 / 11 / 43.1  | legitimate exception | H3     |
| `tests/unit/period-controller-summary-races.test.ts:211`                                   | `fetchMock`               | 12 / 12 / 43.1  | legitimate exception | H3     |
| `src/lib/components/dashboard/BudgetPeriodForm.svelte:78`                                  | `<arrow>`                 | 11 / 7 / 132.0  | contract-required    | H2     |
| `src/lib/components/dashboard/PeriodRangeForm.svelte:139`                                  | `<arrow>`                 | 11 / 6 / 132.0  | contract-required    | H2     |
| `src/lib/dashboard/history-controller-state.svelte.ts:73`                                  | `<anonymous>`             | 11 / 9 / 37.1   | contract-required    | H2     |
| `src/lib/dashboard/period-update-api.ts:81`                                                | `parseSnapshot`           | 11 / 4 / 37.1   | contract-required    | H2     |
| `src/lib/dashboard/period-update-api.ts:184`                                               | `isPeriodSummary`         | 11 / 2 / 37.1   | contract-required    | H2     |
| `tests/integration/helpers/daily-operation-history-mutations.test.ts:23`                   | `historyRow`              | 11 / 10 / 37.1  | legitimate exception | H3     |
| `tests/unit/period-controller-selection-races.test.ts:382`                                 | `fetchMock`               | 11 / 9 / 37.1   | legitimate exception | H3     |
| `src/lib/components/dashboard/DashboardWorkspace.svelte:136`                               | `<arrow>`                 | 10 / 4 / 110.0  | contract-required    | H2     |
| `src/lib/dashboard/day-entry-summary-reconciliation.ts:31`                                 | `<anonymous>`             | 10 / 5 / 31.6   | contract-required    | H2     |
| `src/lib/dashboard/history-summary-reconciliation.ts:88`                                   | `<anonymous>`             | 10 / 7 / 31.6   | contract-required    | H2     |
| `src/lib/dashboard/period-controller-create-effect.ts:42`                                  | `<anonymous>`             | 10 / 10 / 31.6  | contract-required    | H2     |
| `src/lib/dashboard/period-controller-update-effect.ts:79`                                  | `<anonymous>`             | 10 / 11 / 31.6  | contract-required    | H2     |
| `src/lib/server/services/period-summary/period-summary-calculator.ts:66`                   | `<anonymous>`             | 10 / 10 / 31.6  | contract-required    | H2     |
| `tests/e2e/period-boundary-confirmation-recovery-scenarios.ts:14`                          | `<arrow>`                 | 10 / 9 / 31.6   | legitimate exception | H3     |
| `tests/unit/dashboard-history-mutation-races.test.ts:77`                                   | `fetchMock`               | 10 / 8 / 31.6   | legitimate exception | H3     |
| `tests/unit/day-entry-controller-history-mutation.test.ts:180`                             | `fetchMock`               | 10 / 8 / 31.6   | legitimate exception | H3     |
| `tests/unit/period-controller-confirmation.test.ts:35`                                     | `<arrow>`                 | 10 / 3 / 31.6   | legitimate exception | H3     |
| `tests/unit/period-controller-confirmation.test.ts:106`                                    | `fetchMock`               | 10 / 8 / 31.6   | legitimate exception | H3     |
| `tests/unit/period-controller-create-recovery.test.ts:254`                                 | `<arrow>`                 | 10 / 11 / 31.6  | legitimate exception | H3     |
| `tests/unit/period-controller-summary-races.test.ts:133`                                   | `fetchMock`               | 10 / 8 / 31.6   | legitimate exception | H3     |
| `src/lib/components/HistoryPanel.svelte:144`                                               | `saveEdit`                | 9 / 8 / 90.0    | contract-required    | H2     |
| `src/lib/components/dashboard/DashboardWorkspace.svelte:113`                               | `<arrow>`                 | 9 / 9 / 90.0    | contract-required    | H2     |
| `src/routes/+page.svelte:23`                                                               | `restoreDayEntryFocus`    | 9 / 6 / 90.0    | contract-required    | H2     |
| `src/lib/components/HistoryPanel.svelte:249`                                               | `retry`                   | 8 / 5 / 72.0    | contract-required    | H2     |
| `src/lib/components/calendar/PeriodCalendarMonth.svelte:53`                                | `<template>`              | 8 / 26 / —      | fix                  | H1     |
| `src/lib/components/HistoryPanel.svelte:173`                                               | `restoreDeletedFocus`     | 7 / 4 / 56.0    | contract-required    | H2     |
| `src/lib/components/PeriodCalendar.svelte:42`                                              | `<arrow>`                 | 7 / 6 / 56.0    | contract-required    | H2     |
| `src/lib/components/dashboard/CreatePeriodPanel.svelte:97`                                 | `submit`                  | 7 / 8 / 56.0    | contract-required    | H2     |
| `src/lib/components/dashboard/PeriodRangeForm.svelte:159`                                  | `submit`                  | 7 / 5 / 56.0    | contract-required    | H2     |
| `src/lib/components/day-entry/HistoryRow.svelte:174`                                       | `restoreFailureFocus`     | 7 / 5 / 56.0    | contract-required    | H2     |
| `src/routes/api/__test/reset/+server.ts:44`                                                | `POST`                    | 7 / 4 / 56.0    | contract-required    | H2     |
| `src/lib/components/dashboard/BudgetPeriodForm.svelte:97`                                  | `submit`                  | 6 / 4 / 42.0    | contract-required    | H2     |
| `src/lib/components/day-entry/HistoryRow.svelte:195`                                       | `handleSaveEdit`          | 6 / 5 / 42.0    | contract-required    | H2     |
| `src/lib/components/dashboard/DashboardWorkspace.svelte:83`                                | `retrySummary`            | 5 / 2 / 30.0    | contract-required    | H2     |
| `src/lib/components/dashboard/DashboardWorkspace.svelte:94`                                | `requestCalendarDayEntry` | 5 / 2 / 30.0    | contract-required    | H2     |
| `src/lib/components/dashboard/PeriodRangeForm.svelte:134`                                  | `<arrow>`                 | 5 / 4 / 30.0    | contract-required    | H2     |
| `src/lib/components/day-entry/DayEntryForm.svelte:67`                                      | `handleSubmit`            | 5 / 4 / 30.0    | contract-required    | H2     |
| `src/lib/components/day-entry/HistoryRow.svelte:86`                                        | `<arrow>`                 | 5 / 2 / 30.0    | contract-required    | H2     |

No health rule, threshold or function is suppressed. The classification records a
review decision, not permission to delete code. In particular, H2/H4 stay visible
until evidence resolves them; they are not quietly assigned to #353's fix list.

The confirmation outcome helper split resolved the historical `period-controller-confirm-effect.ts` anonymous health finding shown above. Its resolved identity was removed from both baseline maps; no thresholds or exceptions changed.

The history replay cleanup also resolves the historical H4 identity
`tests/integration/helpers/period-d1-fake-modules/daily-total-sql.ts` /
`applyDailyTotalMutation`. The fake now selects the persisted final history total
instead of replaying the chain again. Fallow 3.38.1 reports cyclomatic 14 and
cognitive 15 (previously 17 / 18), within the unchanged default thresholds of
20 / 15. The fresh whole-project raw report contains no finding for this file;
only its `complexity_moderate` entry was removed from both baseline maps.
Real SQLite replay, ordering, isolation and rollback tests preserve the contract;
no new exception, suppression, threshold change or bulk refresh was introduced.

On 2026-12-15, Fallow 3.56.0 and [3.57.0](https://github.com/fallow-rs/fallow/blob/v3.57.0/CHANGELOG.md#3570---2026-12-11)
reported the same 51 health findings on `cd95963` (8 critical, 16 high, 27 moderate).
The #619 extraction left a stale `period-summary-calculator.ts` / `<anonymous>`
identity after its file count was removed. In `DashboardWorkspace.svelte`, #511
reduced estimated CRAP for the `tick().then` callback at line 225 from 56 to 42.
It remains an H2 finding. Both maps now count one fewer high and one more
moderate finding. Restoring either pre-change file trips the revised gate.

On 2026-12-24, the period settings focus changes against `45f593e` removed
the remaining application clone (D10, budget and date form focus recovery).
Fallow 3.59.1 reported 3 test-only clone groups instead of 4 groups and 45
duplicated lines instead of 72. Dead code remained at zero. Four H2 estimates
cleared, one critical post-tick callback in each form and the two submit handlers
(high for dates, moderate for budget). The remaining 46 health findings comprise
6 critical, 15 high and 25 moderate. Only the resolved clone and these four
counts were removed. Focus recovery is covered by unit tests and Playwright,
including navigation to another period during a pending save.

The subsequent cleanup removed all three test clone groups. The browser tests
pass the expected successor budget to the shared check. The API tests keep
distinct invalidating inputs and share the conflict and unchanged-period
assertions. The period update fallback and the fake's old history insert no
longer exceed the health threshold. The create panel's submit handler dropped
from high to moderate, leaving 44 estimated health findings.

The 44 remaining estimates covered 22 UI callbacks, 10 dashboard functions
and 12 test helpers or scenarios. Sharing focus ownership and validation,
separating mutation settlement from refresh, and simplifying fixture and
request matching cleared those findings in the raw 3.59.1 report. Both
health count maps are now empty. The thresholds, advisory target keys and
static coverage model are unchanged. Browser tests check the UI flows,
which the static estimate treats as uncovered.

## Native baseline files and review workflow

`dead-code.baseline.json`, `dupes.baseline.json`, and `health.baseline.json` are the
pinned tool's native outputs. They contain relative identifiers/counts only, not raw
source fragments, local filesystem paths, logs, or credentials. Health is saved in
identity mode, which is more precise than per-file counts but still cannot distinguish
same-named/anonymous functions in one file. Duplication identities can change after
source moves or analyzer upgrades. Neither format is a complete correctness proof.

To compare locally without overwriting the captured inventory:

```bash
pnpm exec svelte-kit sync
pnpm exec fallow dead-code --baseline tooling/fallow/dead-code.baseline.json
pnpm exec fallow dupes --baseline tooling/fallow/dupes.baseline.json
pnpm exec fallow health --baseline-mode identity --baseline tooling/fallow/health.baseline.json
```

These commands hide known identities **only for review of changes**. A clean comparison
is not a clean raw report. Use `pnpm fallow:ci` for the enforced policy above. Always inspect
the full reports first. When a reviewed change resolves entries, remove them; do not rebaseline new
problems as a shortcut. Refresh only after reviewing every changed finding:

```bash
pnpm exec fallow dead-code --save-baseline tooling/fallow/dead-code.baseline.json
pnpm exec fallow dupes --save-baseline tooling/fallow/dupes.baseline.json
pnpm exec fallow health --baseline-mode identity --save-baseline tooling/fallow/health.baseline.json
pnpm exec prettier --write tooling/fallow/*.json
```

Run these individually because a successful analysis with findings can exit 1. Update
this document's source revision, date, counts and classifications with the same review.
Validate on a fresh install/sync and after build to ensure generated output does not
change the finding identities. Re-run the fixture tests when changing config/version.

Version-specific references: the installed `node_modules/fallow/schema.json`, CLI
`--help` and `fallow/types` are authoritative for this pin; the
[upstream configuration guide](https://fallow.tools/docs/configuration/overview/),
[dead-code reference](https://fallow.tools/docs/cli/dead-code/),
[health reference](https://fallow.tools/docs/cli/health/) and
[suppression guide](https://fallow.tools/docs/configuration/suppression/) describe the
workflow but may move ahead of the locked version.
