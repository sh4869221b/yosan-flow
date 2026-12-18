import assert from "node:assert/strict";

export type Database = { uuid: string; name: string };
export const workerName = "yosan-flow-pr";
export function names(number: number) {
  assert(Number.isSafeInteger(number) && number > 0, "Invalid PR number");
  return { preview: `pr-${number}`, database: `yosan-flow-pr-${number}` };
}

export function selectDatabase(
  number: number,
  databases: Database[],
  protectedIds: string[],
) {
  const matches = databases.filter((db) => db.name === names(number).database);
  assert(matches.length <= 1, "Ambiguous database name");
  const db = matches[0];
  if (db) {
    assert(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        db.uuid,
      ),
      "Invalid database UUID",
    );
    assert(!protectedIds.includes(db.uuid), "Protected database UUID");
    assert(
      databases.filter((other) => other.uuid === db.uuid).length === 1,
      "Shared database UUID",
    );
  }
  return db;
}

export function cleanupNumbers(
  databases: Database[],
  previews: { name: string }[],
  closed: number[],
  protectedIds: string[],
) {
  const numbers = new Set<number>();
  function add(name: string, pattern: RegExp) {
    const n = Number(pattern.exec(name)?.[1]);
    if (Number.isSafeInteger(n) && n > 0) numbers.add(n);
  }
  for (const db of databases) add(db.name, /^yosan-flow-pr-([1-9][0-9]*)$/);
  for (const preview of previews) add(preview.name, /^pr-([1-9][0-9]*)$/);
  return [...new Set(closed)]
    .filter((n) => numbers.has(n))
    .filter((n) => {
      try {
        selectDatabase(n, databases, protectedIds);
        return true;
      } catch {
        // Ambiguous, invalid, or protected DB identities must not delete their Worker either.
        return false;
      }
    })
    .sort((a, b) => a - b);
}

export function previewUrl(number: number, value: string) {
  const url = new URL(value);
  assert(
    url.protocol === "https:" && !url.username && !url.password && !url.port,
  );
  assert(
    new RegExp(
      `^${names(number).preview}-${workerName}\\.[a-z0-9-]+\\.workers\\.dev$`,
    ).test(url.hostname),
    "Unexpected Preview URL",
  );
  assert(url.pathname === "/" && !url.search && !url.hash);
  return url.origin;
}
