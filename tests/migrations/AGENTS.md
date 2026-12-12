# Migration safety

Run `pnpm db:verify` from the root. Follow the [migration safety gate](../../CONTRIBUTING.md#migration-safety-gate) for base selection and fixture policy.

- `history.ts` compares the entire tracked `migrations/` tree with the base. Only the journal permits append-only edits to an existing file. Keep notes and fixtures outside that tree. Use the merge base with `origin/main` or the documented `MIGRATION_BASE_REF`.
- Check generated metadata and the physical SQLite schema independently. Keep fresh installs and upgrades with both legacy migrations recorded. Preserve original values, keys, rowids and replay order.
- Use `history-order-upgrade.test.ts` for cutover behavior and `history-replay.test.ts` for replay and rollback. Keep the SQLite adapter tests separate from `wrangler.test.ts`, which exercises the actual local D1 migration ledger.
