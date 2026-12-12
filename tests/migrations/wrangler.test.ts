import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { expect, it } from "vitest";
import { historyCutoverMigration, readMigrations } from "./history";
import {
  legacyData,
  legacyProjection,
  legacyTables,
  upgradedTable,
} from "./preservation";

const root = resolve(import.meta.dirname, "../..");
const cli = join(
  dirname(createRequire(import.meta.url).resolve("wrangler/package.json")),
  "bin/wrangler.js",
);

it("uses Wrangler's actual pending-migration ledger for empty and legacy local D1", () => {
  const directory = mkdtempSync(join(root, ".tmp-migration-d1-"));
  const staged = join(directory, "migrations");
  mkdirSync(staged);
  const config = join(directory, "wrangler.json");
  writeFileSync(
    config,
    JSON.stringify({
      name: "migration-safety",
      compatibility_date: "2026-09-01",
      d1_databases: [
        {
          binding: "DB",
          database_name: "migration-safety",
          database_id: "00000000-0000-0000-0000-000000000000",
          migrations_dir: staged,
          migrations_pattern: `${staged}/*.sql`,
        },
      ],
    }),
  );
  const migrations = readMigrations();
  const copy = (items: typeof migrations) => {
    for (const { name, sql } of items) writeFileSync(join(staged, name), sql);
  };
  const run = (state: string, args: string[], expectedStatus = 0) => {
    const result = spawnSync(
      process.execPath,
      [
        cli,
        "d1",
        ...args,
        "--local",
        "--config",
        config,
        "--persist-to",
        join(directory, state),
      ],
      {
        cwd: directory,
        encoding: "utf8",
        timeout: 60_000,
        env: {
          ...process.env,
          CI: "1",
          WRANGLER_SEND_METRICS: "false",
          XDG_CONFIG_HOME: join(directory, "config"),
        },
      },
    );
    expect(result.error).toBeUndefined();
    expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(
      expectedStatus,
    );
    return expectedStatus ? result.stdout + result.stderr : result.stdout;
  };
  const query = (state: string, sql: string) =>
    JSON.parse(run(state, ["execute", "DB", "--json", "--command", sql])) as {
      results: Record<string, unknown>[];
      success: boolean;
    }[];
  const diagnosticSql = (...args: string[]) =>
    execFileSync(
      process.execPath,
      [join(root, "scripts/day-entry-cutover-diagnostics.ts"), ...args],
      { encoding: "utf8" },
    );
  const read = (state: string, upgraded = true) =>
    query(
      state,
      legacyTables
        .map(
          (table) =>
            `SELECT ${legacyProjection(table)} FROM ${upgraded ? upgradedTable(table) : table} ORDER BY rowid;`,
        )
        .join("\n"),
    ).map(({ results }) => results);
  try {
    copy(migrations.slice(0, 2));
    run("legacy", ["migrations", "apply", "DB"]);
    const fixture = join(directory, "fixture.sql");
    writeFileSync(fixture, legacyData);
    run("legacy", ["execute", "DB", "--file", fixture]);
    const before = read("legacy", false);
    expect(before.map((rows) => rows.length)).toEqual([3, 2, 4]);
    const legacyDiagnostic = diagnosticSql("--legacy-schema");
    expect(query("legacy", legacyDiagnostic)).toMatchObject([
      { success: true, results: [] },
    ]);
    run("blocked", ["migrations", "apply", "DB"]);
    run("blocked", ["execute", "DB", "--file", fixture]);
    query(
      "blocked",
      "UPDATE daily_totals SET total_used_yen = 999 WHERE budget_period_id = 'period-current';",
    );
    const expectedDiagnostic = [
      {
        success: true,
        results: [
          {
            budget_period_id: "period-current",
            date: "2026-09-30",
            issue: "inconsistent_ledger",
          },
        ],
      },
    ];
    expect(query("blocked", legacyDiagnostic)).toMatchObject(
      expectedDiagnostic,
    );
    copy(migrations.slice(2));
    const blocked = run("blocked", ["migrations", "apply", "DB"], 1);
    expect(blocked).toContain("LEGACY_HISTORY_ORDER_UNRESOLVED");
    expect(query("blocked", diagnosticSql())).toMatchObject(expectedDiagnostic);
    expect(
      query(
        "blocked",
        "SELECT total_used_yen FROM daily_totals WHERE budget_period_id = 'period-current'",
      )[0].results,
    ).toEqual([{ total_used_yen: 999 }]);
    expect(
      query(
        "blocked",
        "SELECT name FROM sqlite_schema WHERE name LIKE '%cutover%' OR name LIKE '%_v2'",
      )[0].results,
    ).toEqual([]);
    expect(
      query(
        "blocked",
        "SELECT name FROM d1_migrations ORDER BY id",
      )[0].results.map(({ name }) => name),
    ).toEqual(
      migrations
        .filter(({ name }) => name < historyCutoverMigration)
        .map(({ name }) => name),
    );
    run("legacy", ["migrations", "apply", "DB"]);
    expect(read("legacy")).toEqual(before);
    run("empty", ["migrations", "apply", "DB"]);
    expect(read("empty")).toEqual([[], [], []]);
    for (const state of ["empty", "legacy"]) {
      const records = query(
        state,
        "SELECT name FROM d1_migrations ORDER BY id",
      )[0].results;
      expect(records.map(({ name }) => name)).toEqual(
        migrations.map(({ name }) => name),
      );
      expect(query(state, "PRAGMA foreign_key_check")[0].results).toEqual([]);
      run(state, ["migrations", "apply", "DB"]);
      expect(
        query(state, "SELECT name FROM d1_migrations ORDER BY id")[0].results,
      ).toEqual(records);
    }
    expect(read("legacy")).toEqual(before);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 120_000);
