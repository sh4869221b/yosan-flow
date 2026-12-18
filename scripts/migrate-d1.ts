import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import config from "../cloudflare.config.ts";

const [, , mode, ...args] = process.argv;
assert(
  mode === "preview" || mode === "production",
  "Expected preview or production",
);
assert(
  args.length === 0 || (args.length === 1 && args[0] === "--dry-run"),
  "Only --dry-run is supported",
);

// cf requires an ID, not the DB binding name. Use the deployment's own target.
const { worker } = config({ mode, isPreview: false });
assert(worker.env.DB.id, "Missing D1 database ID");
execFileSync(
  "cf",
  ["d1", "migrations", "apply", worker.env.DB.id, "--mode", mode, ...args],
  { stdio: "inherit" },
);
