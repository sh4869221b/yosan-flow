import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const ci = readFileSync(".github/workflows/ci.yml", "utf8");
const manual = readFileSync(".github/workflows/e2e.yml", "utf8");
const collector = readFileSync("scripts/e2e-ci-summary.sh", "utf8");
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

describe("E2E shard inventory", () => {
  it("keeps the runtime denominator, stable CI check names, manual matrix and dependencies aligned", () => {
    const count = Number(ci.match(/^  E2E_SHARD_COUNT: (\d+)$/m)?.[1]);
    expect(count).toBe(2);
    expect(manual.match(/^  E2E_SHARD_COUNT: (\d+)$/m)?.[1]).toBe(
      String(count),
    );
    const ids = Array.from({ length: count }, (_, i) => `e2e-shard-${i + 1}`);
    expect(
      [...ci.matchAll(/^  (e2e-shard-\d+):$/gm)].map((match) => match[1]),
    ).toEqual(ids);
    for (const [index, id] of ids.entries()) {
      const job = ci.split(`  ${id}:\n`)[1].split(/^  \S+:$/m)[0];
      expect(job).toContain(`name: E2E tests (shard ${index + 1}/${count})`);
      expect(job).toContain(`E2E_SHARD: ${index + 1}`);
      expect(job).toContain("needs: changes");
    }
    expect(manual).toContain(`shard: [${ids.map((_, i) => i + 1).join(", ")}]`);
    expect(manual).toContain(
      "name: Playwright E2E (shard ${{ matrix.shard }}/" + count + ")",
    );
    expect(manual).toContain("fail-fast: false");
    expect(ci).toContain(`needs: [changes, ${ids.join(", ")}]`);
    const quality = ci.split("  quality:\n")[1];
    expect(
      quality
        .match(/^\s+- e2e-shard-\d+$/gm)
        ?.map((line) => line.trim().slice(2)),
    ).toEqual(ids);
  });

  it("uses matching artifact names, attempt-qualified job lookup and one shared collector", () => {
    for (const [text, shard, name] of [
      [ci, "env.E2E_SHARD", "E2E tests"],
      [manual, "matrix.shard", "Playwright E2E"],
    ]) {
      expect(text).toContain(
        "name: e2e-timing-${{ github.run_id }}-${{ github.run_attempt }}-shard-${{ " +
          shard +
          " }}",
      );
      expect(text).toContain(
        "name: e2e-diagnostics-${{ github.run_id }}-${{ github.run_attempt }}-shard-${{ " +
          shard +
          " }}",
      );
      expect(text).toContain(
        "run: bash scripts/e2e-ci-summary.sh " + JSON.stringify(name),
      );
    }
    expect(collector).toContain(
      'artifact_name="e2e-timing-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT-shard-$shard"',
    );
    expect(collector).toContain(
      "/attempts/$GITHUB_RUN_ATTEMPT/jobs?per_page=100",
    );
    expect(collector).toContain(
      '--job-name "$job_prefix (shard $shard/$E2E_SHARD_COUNT)"',
    );
    expect(collector).toContain('"$summary_dir/shard-$shard"');
  });
});

function collect(prefix: string, mode: string, count = "2") {
  const dir = mkdtempSync(join(tmpdir(), "e2e-collector-"));
  dirs.push(dir);
  const bin = join(dir, "bin");
  mkdirSync(bin);
  mkdirSync(join(dir, "scripts"));
  copyFileSync(
    resolve("scripts/e2e-summary.ts"),
    join(dir, "scripts/e2e-summary.ts"),
  );
  const gh = join(bin, "gh");
  writeFileSync(
    gh,
    `#!/usr/bin/env bash
set -euo pipefail
if [[ "$1" == api && "$2" != --paginate ]]; then
  printf '{"jobs":[{"name":"%s (shard 1/2)","status":"completed","started_at":"2026-09-12T00:00:00Z","completed_at":"2026-09-12T00:01:00Z"},{"name":"%s (shard 2/2)","status":"completed","started_at":"2026-09-12T00:00:00Z","completed_at":"2026-09-12T00:01:00Z"}]}\\n' "$TEST_PREFIX" "$TEST_PREFIX"
elif [[ "$1" == api && "$2" == --paginate ]]; then
  if [[ "${"$"}{*: -1}" == *shard-1* ]]; then
    case "$TEST_MODE" in
      missing) exit 0;;
      api-failure) exit 1;;
      ambiguous) printf '%s\\n' 1 2; exit 0;;
    esac
  fi
  echo 42
elif [[ "$1" == run && "$2" == download ]]; then
  shift 3
  name="" target=""
  while (($#)); do
    case "$1" in
      --name) name="$2"; shift 2;;
      --dir) target="$2"; shift 2;;
      --repo) shift 2;;
      *) exit 2;;
    esac
  done
  case "$name" in e2e-timing-99-3-shard-[12]) ;; *) exit 2;; esac
  mkdir -p "$target/test-results"
  if [[ "$name" == *shard-1 && "$TEST_MODE" == download-failure ]]; then exit 1; fi
  if [[ "$name" == *shard-1 && "$TEST_MODE" == malformed ]]; then
    echo '{' > "$target/test-results/results.json"
  else
    echo '{"suites":[],"stats":{"duration":0,"expected":0,"unexpected":0,"flaky":0,"skipped":0}}' > "$target/test-results/results.json"
  fi
else
  exit 2
fi
`,
    { mode: 0o755 },
  );
  const result = spawnSync(
    "bash",
    [resolve("scripts/e2e-ci-summary.sh"), prefix],
    {
      cwd: dir,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: [bin, dirname(process.execPath), process.env.PATH].join(":"),
        TEST_PREFIX: prefix,
        TEST_MODE: mode,
        E2E_SHARD_COUNT: count,
        GITHUB_REPOSITORY: "fixture/fixture",
        GITHUB_RUN_ID: "99",
        GITHUB_RUN_ATTEMPT: "3",
        GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
      },
    },
  );
  return result;
}

describe("shared timing collector", () => {
  it.each(["E2E tests", "Playwright E2E"])(
    "renders both %s shard summaries",
    (prefix) => {
      const result = collect(prefix, "ok");
      expect(result.status).toBe(0);
      expect(result.stdout).toContain(`Job: ${prefix} (shard 1/2)`);
      expect(result.stdout).toContain(`Job: ${prefix} (shard 2/2)`);
      expect(result.stdout.match(/\| 0 \| 0 \| 0 \| 0 \| 0 \|/g)).toHaveLength(
        2,
      );
    },
  );

  it("reports a missing artifact as unavailable and keeps the other shard", () => {
    const result = collect("E2E tests", "missing");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Unavailable: Playwright JSON report");
    expect(result.stdout).toContain("Job: E2E tests (shard 2/2)");
  });

  it.each(["download-failure", "api-failure", "malformed", "ambiguous"])(
    "returns nonzero for %s while still reporting the second shard",
    (mode) => {
      const result = collect("E2E tests", mode);
      expect(result.status).toBe(1);
      expect(result.stdout).toContain("Job: E2E tests (shard 2/2)");
    },
  );

  it("rejects a missing or malformed runtime denominator", () => {
    for (const count of ["", "0", "bad"]) {
      expect(collect("E2E tests", "ok", count).status).toBe(1);
    }
  });
});
