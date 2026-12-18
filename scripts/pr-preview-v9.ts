// The workflow_run for the migration PR still runs main's adapter-v9 workflow.
// Remove this bridge once the v10 workflow is on the default branch.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

if (
  process.env.GITHUB_WORKFLOW === "PR Preview" &&
  process.env.GITHUB_JOB === "build"
) {
  const output = ".cloudflare/output/v1/workers/default";
  const target = ".svelte-kit/cloudflare";
  const worker = JSON.parse(
    readFileSync(`${output}/worker.config.json`, "utf8"),
  );
  mkdirSync(`${target}/worker`, { recursive: true });
  cpSync(`${output}/assets`, `${target}/client`, { recursive: true });
  writeFileSync(
    `${target}/worker/wrangler.json`,
    JSON.stringify({
      name: worker.name,
      main: `../../../${output}/bundle/index.js`,
      compatibility_date: worker.compatibilityDate,
      compatibility_flags: worker.compatibilityFlags,
    }),
  );
}
