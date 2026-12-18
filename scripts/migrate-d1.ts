import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { databases } from "./cloudflare-databases.ts";

const [, , mode, ...args] = process.argv;
assert(
  mode === "local" || mode === "preview" || mode === "production",
  "Expected local, preview or production",
);
assert(
  args.length === 0 ||
    (args.length === 1 && ["--dry-run", "--list"].includes(args[0])),
  "Only --list or --dry-run is supported",
);

const list = args[0] === "--list";
execFileSync(
  "cf",
  [
    "d1",
    "migrations",
    list ? "list" : "apply",
    databases[mode].id,
    ...(mode === "local" ? ["--local"] : ["--mode", mode]),
    ...(list ? [] : args),
  ],
  { stdio: "inherit" },
);
