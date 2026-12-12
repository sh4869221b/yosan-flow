# Application services

- Keep D1 and in-memory results and errors consistent. Cache services per DB binding, keep clocks and IDs injectable, and never fall back to memory on a missing binding.
- Exclude out-of-period totals. Separate earlier spending from today's usage. Future and expired periods have no active pace dates. When parallel reads fail, report the totals error first.
- Propose boundary changes only for explicitly linked, contiguous periods. Write nothing until confirmation. Recheck the proposal against current data and update both periods atomically or report a conflict. Never move spending or cascade changes.
- Check day membership. Repeating the same key and command must not add spending twice. Reject conflicting reuse and replay history changes in persisted order.

Check pace and bounds in `month-summary-*` unit tests and mutation parity in `tests/integration/api/`.
