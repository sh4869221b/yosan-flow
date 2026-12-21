# Test boundaries

Use the first layer that can observe the failure. Calculation and input matrices
run under Vitest. Browser-generated requests, page state, error recovery, focus
and layout run in Playwright. HTTP contracts that depend on routing or stored
state run against the actual bundled SvelteKit Worker.

## Reproduce the Worker checks

```sh
pnpm build
pnpm run build:pr-preview
node --test tooling/pr-preview/bundle.test.mjs
node --test tests/worker/*.test.ts
```

The required Build job already produces this module. Node orchestrates
`@cloudflare/test-server`. Each test starts a private workerd, applies the
project migrations, exercises the public HTTP routes and closes its D1 instance.
Only the reset test supplies a disposable token. The original bundle smoke test
still expects 404 without it. Keep `pnpm db:verify` for the real local D1 migration
ledger, legacy upgrades, replay and rollback. The regular integration suite
also covers injected services, SQL and concurrency.

## What moved

The references below use the [baseline E2E tree](https://github.com/sh4869221b/yosan-flow/tree/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e).
At that revision, number the entries from `pnpm exec playwright test --list`
starting at P001, excluding the heading and total. The numbers identify this
review only. Test discovery and sharding use the normal Playwright configuration.

| Original case and assertion lines                                                     | New detector                                                                                                                              | Browser check retained                                                                                                         |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| P006, 65/87                                                                           | [Independent PUT fields](../../tests/worker/period-persistence.test.ts)                                                                   | Actual budget-only and range-only bodies, reconciled display                                                                   |
| P007, 115–139                                                                         | [Budget submissions](../../tests/unit/client-input-validation-boundary.test.ts)                                                           | Empty, malformed and unsafe drafts, alert association, focus, correction and no PUT                                            |
| P044, 75–84 and P048, 32–43                                                           | [Raw yen inputs](../../tests/unit/client-yen-input.test.ts) and [draft replacement](../../tests/unit/day-entry-controller-drafts.test.ts) | Actual text controls, empty/unsafe values, no invalid PATCH or add, memo and focus. P045 and P082 also exercise exponent input |
| P051, 211 and P161, 57–60                                                             | [History, totals and receipts](../../tests/worker/day-entry.test.ts)                                                                      | Lost response, fallback key reuse, one browser write on navigation, no-store and restored amount                               |
| P090–P092, 133/143/213                                                                | [Invalid and corrected creation](../../tests/worker/period-persistence.test.ts)                                                           | No write before correction, navigation/reload hydration, selected ID, dates, budget and focus                                  |
| P075 (218), P089, P100, P108–P114, P121 (245), P134–P135, helpers 181–204 and 235–241 | [Proposal, confirmation and replay](../../tests/worker/period-boundary.test.ts)                                                           | Cancel/Escape, confirmation traffic, both date labels, reload, mobile and desktop. P109 and P110 retain the API evidence files |
| P115, 50 and P122, 284/287                                                            | [Intervening changes on either side](../../tests/worker/period-boundary.test.ts)                                                          | HTTP status, re-edit, feedback, focus, current selection and P115 stale-state evidence                                         |
| P117–P118, 128/131/162/171                                                            | [Independent neighbors](../../tests/worker/period-persistence.test.ts)                                                                    | No confirmation dialog and the actual displayed dates                                                                          |
| P119–P120, 205/212/213                                                                | [Rejected pair and all four tables](../../tests/worker/period-boundary.test.ts)                                                           | Both rejection messages, one range request, 400 from the UI request and unchanged visible range                                |
| P124–P127, 158–163/203–207                                                            | [Committed and conflicting pairs](../../tests/worker/period-boundary.test.ts)                                                             | Proposal fields and confirmation target, no writes during GET recovery, dirty drafts, selection and focus                      |
| P177–P178, 145/155                                                                    | [Committed budget with and without summary](../../tests/worker/day-entry.test.ts)                                                         | Held PATCH and PUT, exact 777 yen payload, updated day, fallback, alert and reload with an isolated legacy fixture             |
| P186, 287–295/313/316                                                                 | [Exact yen allocation](../../tests/unit/period-summary-dashboard.test.ts)                                                                 | Fixed formatted values, color and hidden state. P187 retains mobile presentation                                               |
| P191, 84–98                                                                           | [CSRF, token and reset state](../../tests/worker/reset.test.ts)                                                                           | No page interaction. The browser suite still resets and verifies its own database                                              |

The rule suite also covers the numeric outcomes behind P024, P182–P183 and
P187–P188. Worker checks cover the readback behind P044, P046–P047 and P185,
competing confirmations, rejection of another database's save key, and retry
receipts. Keep these UI scenarios for their visible effects.

## Checks behind this split

At the pinned revision, an audit of the TypeScript syntax and Playwright
reporter steps located 1,621 matcher expressions across 201 cases. All were
observed. Of those, 1,581 remain as written, including shared helpers called
from fewer cases. The table above accounts for the other 40 and the reduced
input loops. The new suite also has 34 new or rewritten UI expressions.
All 200 retained Playwright IDs passed. Counts describe this review only.

To check detection in a disposable checkout, change one condition at a time,
run the affected tests, restore the condition and rerun. Rebuild the Worker
and its single-module bundle after every server change. Examples verified
locally include accepting `1e3`, losing the daily rounding remainder, including
today’s spending in the pace too early, accepting a stale confirmation,
writing a second history on retry, returning an incorrect status or omitting
a null summary, and leaving a receipt after reset. Each produced an assertion
failure. The restored suites passed.

Changing only the visible labels left a gap in an early revision. In a local
copy, an extra budget PUT after dismissal or recovery left the displayed
range intact. In another case an unavailable summary hid the wrong submitted
amount. The original readbacks caught these eight cases (P075, P119–P121,
P124–P126 and P177). Their replacements now check the browser's mutation
sequence or exact budget body. Retain these checks alongside the D1 contracts.

## Complete baseline index

Each range below covers every expanded case in order, including both integrated
journeys. The source link points to the original declaration. Shared helpers
and hooks belong to their callers. P191 is the only case transferred in full.

| Cases     | Original source                                                                                                                                                                         | Reason for browser coverage                                            |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| P001–P003 | [basic-controls](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-basic-controls.spec.ts#L15)                                 | Native selection, keyboard and resume                                  |
| P004–P005 | [basic-controls](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-basic-controls.spec.ts#L310)                                | Keyboard focus geometry at both widths                                 |
| P006      | [budget-settings](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-budget-settings.spec.ts#L27)                               | Partial PUT from an edited form and reconciled values                  |
| P007      | [budget-settings](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-budget-settings.spec.ts#L93)                               | Draft, focus, ARIA errors, suppressed PUT and correction               |
| P008–P018 | [budget-settings](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-budget-settings.spec.ts#L153)                              | Budget focus, drafts, failure, retry and responsive keyboard flow      |
| P019–P023 | [calendar](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-calendar.spec.ts#L17)                                             | Roving focus, activation, selection and period switch                  |
| P024      | [calendar](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-calendar.spec.ts#L263)                                            | Future calendar activation and allowance display                       |
| P025–P027 | [calendar](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-calendar.spec.ts#L289)                                            | Saving controls, cell layout and forced colors                         |
| P028–P033 | [create-calendar-usability](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-create-calendar-usability.spec.ts#L18)           | ID disclosure and calendar fit across viewports                        |
| P034–P042 | [create-period](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-create-period.spec.ts#L19)                                   | Create flows, blocked requests, GET-only recovery and focus            |
| P043      | [cross-mutation-races](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-cross-mutation-races.spec.ts#L12)                     | Browser mutation ordering and visible state                            |
| P044–P045 | [day-entry-add-edit](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-day-entry-add-edit.spec.ts#L12)                         | Add, edit, preview text, form order and reload                         |
| P046–P047 | [day-entry-delete-recalculation](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-day-entry-delete-recalculation.spec.ts#L12) | Delete flow, zero memo badge, accessibility and reload                 |
| P048      | [day-entry-failure-handling](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-day-entry-failure-handling.spec.ts#L11)         | Blocked add, alert, retained memo, focus and recovery                  |
| P049–P050 | [day-entry-failure-handling](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-day-entry-failure-handling.spec.ts#L69)         | Modal behavior on failed save or history load                          |
| P051      | [day-entry-failure-handling](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-day-entry-failure-handling.spec.ts#L172)        | Lost response, fallback key reuse and visible total                    |
| P052–P057 | [day-entry-failure-handling](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-day-entry-failure-handling.spec.ts#L267)        | 204 reconciliation via six real browser triggers                       |
| P058–P060 | [day-entry-mobile-controls](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-day-entry-mobile-controls.spec.ts#L17)           | Mobile scrolling, edit/delete and calendar return                      |
| P061–P062 | [day-entry-modal-state-reset](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-day-entry-modal-state-reset.spec.ts#L12)       | Close, Escape, edit reset and draft restoration                        |
| P063–P065 | [day-entry-save-race](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-day-entry-save-race.spec.ts#L13)                       | Delayed responses across dates and modal sessions                      |
| P066      | [day-entry-save-session-race](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-day-entry-save-session-race.spec.ts#L12)       | Delayed responses across dates and modal sessions                      |
| P067–P070 | [day-entry-surface](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-day-entry-surface.spec.ts#L12)                           | Scroll owner, dismissal, announcements and return focus                |
| P071–P075 | [dialog-adapters](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-dialog-adapters.spec.ts#L35)                               | Resize, focus trap, outside click and nested dismissal                 |
| P076–P077 | [history-mutation-races](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-history-mutation-races.spec.ts#L13)                 | Stale history and summary responses in the UI                          |
| P078      | [history-surface](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-history-surface.spec.ts#L53)                               | Browser Intl, time markup and invalid-date fallback                    |
| P079–P088 | [history-surface](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-history-surface.spec.ts#L103)                              | History row state, wrapping, retries, focus and stale results          |
| P089–P092 | [hydration](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-hydration.spec.ts#L38)                                           | SSR, hydration, keyboard and displayed creation results                |
| P093–P094 | [integrated-flow](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-integrated-flow.spec.ts#L20)                               | Entire user journey at 1280px and 375px                                |
| P095–P101 | [mobile-action-sheets](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-mobile-action-sheets.spec.ts#L70)                     | Mobile sheets, desktop disclosures, drafts and focus                   |
| P102–P107 | [motion](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-motion.spec.ts#L18)                                                 | Motion preferences, focus and stacked dialogs                          |
| P108–P110 | [boundary-success](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/period-boundary-confirmation-success-scenarios.ts#L22)              | Boundary sheet, dismissal, double click and diagnostic files           |
| P111–P114 | [boundary-success](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/period-boundary-confirmation-success-scenarios.ts#L344)             | Edited side and both option labels before and after reload             |
| P115      | [boundary-adversarial](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/period-boundary-confirmation-adversarial-scenarios.ts#L24)      | Conflict recovery, focus, new proposal and stale-api.json              |
| P116–P118 | [boundary-adversarial](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/period-boundary-confirmation-adversarial-scenarios.ts#L91)      | No-dialog flows and resulting period labels                            |
| P119–P120 | [boundary-adversarial](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/period-boundary-confirmation-adversarial-scenarios.ts#L191)     | Distinct 400 alerts, unchanged range and no dialog                     |
| P121–P122 | [boundary-adversarial](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/period-boundary-confirmation-adversarial-scenarios.ts#L223)     | Reverse dismissal, stale response and re-edit                          |
| P123–P127 | [boundary-recovery](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/period-boundary-confirmation-recovery-scenarios.ts#L15)            | Warning removal, GET-only recovery, selection and drafts               |
| P128      | [period-labels](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-period-labels.spec.ts#L13)                                   | Inclusive labels while switching periods                               |
| P129–P135 | [period-operation-state](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-period-operation-state.spec.ts#L45)                 | Independent drafts, PUT body, busy state and confirmation              |
| P136–P137 | [period-switch-modal](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-period-switch-modal.spec.ts#L18)                       | Modal dismissal on period switch at both widths                        |
| P138–P147 | [range-settings](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-range-settings.spec.ts#L52)                                 | Range drafts, external change, error, retry and keyboard               |
| P148–P149 | [resume-loading](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-resume-loading.spec.ts#L13)                                 | Foreground versus queued resume loading                                |
| P150      | [resume-review](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-resume-review.spec.ts#L30)                                   | JST rollover, current marker and tab stop                              |
| P151–P160 | [resume-review](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-resume-review.spec.ts#L81)                                   | External changes, stale loads and modal focus on resume                |
| P161      | [resume](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-resume.spec.ts#L26)                                                 | Document history, no-store headers, one write and visible recovery     |
| P162–P167 | [resume](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-resume.spec.ts#L67)                                                 | Browser lifecycle events, drafts, stale saves and reconnect            |
| P168–P172 | [shell](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-shell.spec.ts#L16)                                                   | Shell regions, reachability, selected summary and errors               |
| P173–P175 | [today-action](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-today-action.spec.ts#L13)                                     | Today action eligibility, opening and return focus                     |
| P176      | [yen-boundaries](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-yen-boundaries.spec.ts#L10)                                 | Overflow message, disabled submit and recovery                         |
| P177–P178 | [yen-boundaries](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard-yen-boundaries.spec.ts#L62)                                 | Queued PATCH and PUT, fallback screen and recovery                     |
| P179–P182 | [dashboard](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard.spec.ts#L18)                                                     | Initial creation, IDs, dates, selection and navigation                 |
| P183      | [dashboard](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard.spec.ts#L188)                                                    | Bonus sign, amount and allowance rendering                             |
| P184–P185 | [dashboard](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard.spec.ts#L210)                                                    | Secondary creation and rejected range feedback                         |
| P186–P188 | [dashboard](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/dashboard.spec.ts#L278)                                                    | Formatted adjustments, visibility, colors and overflow                 |
| P189–P190 | [framework-error-retry](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/framework-error-retry.spec.ts#L15)                             | Framework retry, URL, history and focus                                |
| P191      | [framework-error-retry](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/framework-error-retry.spec.ts#L77)                             | No page interaction. Entire guard contract moves to workerd            |
| P192–P201 | [period-range-picker](https://github.com/sh4869221b/yosan-flow/blob/d4d9c2dc669a3781250240e49c52a85213667444/tests/e2e/period-range-picker.spec.ts#L20)                                 | Raw fields, partial and same-day selection, reset, keyboard and mobile |
