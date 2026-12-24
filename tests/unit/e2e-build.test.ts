import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const script = resolve("scripts/e2e-build.ts");
const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), "e2e-build-"));
  directories.push(cwd);
  const bin = join(cwd, "bin");
  mkdirSync(bin);
  const pnpm = join(bin, "pnpm");
  writeFileSync(
    pnpm,
    '#!/bin/sh\n[ "$1" = build:e2e ] || exit 9\n[ "$E2E_TEST_FAIL_BUILD" != 1 ] || exit 7\nmkdir -p .cloudflare/output/v1/workers/default/bundle .cloudflare/output/v1/workers/default/assets/_app .svelte-kit/output/server\nprintf worker > .cloudflare/output/v1/workers/default/bundle/index.js\nprintf asset > .cloudflare/output/v1/workers/default/assets/_app/version.json\nprintf config > .cloudflare/output/v1/workers/default/worker.config.json\nprintf root > .cloudflare/output/v1/config.json\nprintf server > .cloudflare/output/v1/workers/default/bundle/server.js\nprintf index > .svelte-kit/output/server/index.js\n',
  );
  chmodSync(pnpm, 0o755);
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8" });
  git(["init", "--quiet"]);
  writeFileSync(join(cwd, "source.txt"), "source");
  writeFileSync(
    join(cwd, ".gitignore"),
    "bin/\n.svelte-kit/\n.cloudflare/\n.tmp-*\n.env*\n.dev.vars*\n",
  );
  git(["add", "source.txt", ".gitignore"]);
  git([
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "--quiet",
    "-m",
    "fixture",
  ]);
  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    CI: "true",
    GITHUB_ACTIONS: "true",
    GITHUB_SHA: git(["rev-parse", "HEAD"]).trim(),
    GITHUB_RUN_ID: "123",
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_JOB: "e2e-shard-1",
  };
  const run = (command: string, overrides: NodeJS.ProcessEnv = {}) =>
    spawnSync(process.execPath, [script, command], {
      cwd,
      env: { ...env, ...overrides },
      encoding: "utf8",
    });
  const read = (path: string) =>
    JSON.parse(readFileSync(join(cwd, path), "utf8"));
  const write = (path: string, value: unknown) =>
    writeFileSync(join(cwd, path), JSON.stringify(value));
  return { cwd, run, read, write };
}

describe("CI-only E2E prebuild", () => {
  it("accepts the same job's completed build and preserves the original build timing", () => {
    const f = fixture();
    expect(f.run("build").status).toBe(0);
    const timing = f.read(".tmp-e2e-timing.json");
    expect(timing.buildCompletedAt).toBeGreaterThanOrEqual(
      timing.buildStartedAt,
    );
    expect(f.run("verify", { YOSAN_FLOW_E2E_PREBUILT: "1" }).status).toBe(0);
    expect(f.read(".tmp-e2e-timing.json")).toEqual(timing);
  });

  it.each([
    { CI: "" },
    { GITHUB_ACTIONS: "" },
    { GITHUB_SHA: "" },
    { GITHUB_SHA: "0".repeat(40) },
    { GITHUB_RUN_ID: "456" },
    { GITHUB_RUN_ATTEMPT: "2" },
    { GITHUB_JOB: "e2e-shard-2" },
    { NODE_ENV: "changed" },
    { PUBLIC_BUILD_MODE: "changed" },
  ])("rejects another run, checkout or build environment: %j", (overrides) => {
    const f = fixture();
    expect(f.run("build").status).toBe(0);
    expect(f.run("verify", overrides).status).not.toBe(0);
  });

  it.each([
    ".cloudflare/output/v1/workers/default/bundle/index.js",
    ".cloudflare/output/v1/workers/default/assets/_app/version.json",
    ".cloudflare/output/v1/workers/default/bundle/server.js",
    ".cloudflare/output/v1/workers/default/worker.config.json",
    ".cloudflare/output/v1/config.json",
    ".svelte-kit/output/server/index.js",
    "source.txt",
  ])("rejects changed output or source: %s", (path) => {
    const f = fixture();
    expect(f.run("build").status).toBe(0);
    writeFileSync(join(f.cwd, path), "changed");
    expect(f.run("verify").status).not.toBe(0);
  });

  it.each([
    ".tmp-e2e-build.json",
    ".tmp-e2e-timing.json",
    ".cloudflare/output/v1/workers/default/bundle/index.js",
    ".cloudflare/output/v1/workers/default/bundle/server.js",
    ".cloudflare/output/v1/workers/default/worker.config.json",
    ".cloudflare/output/v1/config.json",
    ".svelte-kit/output/server/index.js",
  ])("rejects missing evidence: %s", (path) => {
    const f = fixture();
    expect(f.run("build").status).toBe(0);
    rmSync(join(f.cwd, path));
    expect(f.run("verify").status).not.toBe(0);
  });

  it.each([
    { buildStartedAt: 0 },
    { buildCompletedAt: 0 },
    { readyObservedAt: 123 },
  ])("rejects overwritten or consumed timing: %j", (changes) => {
    const f = fixture();
    expect(f.run("build").status).toBe(0);
    f.write(".tmp-e2e-timing.json", {
      ...f.read(".tmp-e2e-timing.json"),
      ...changes,
    });
    expect(f.run("verify").status).not.toBe(0);
  });

  it.each(["untracked-source.ts", ".env.local", ".dev.vars"])(
    "rejects added build inputs: %s",
    (path) => {
      const f = fixture();
      expect(f.run("build").status).toBe(0);
      writeFileSync(join(f.cwd, path), "changed");
      expect(f.run("verify").status).not.toBe(0);
    },
  );

  it.each(["cwd", "node"])(
    "rejects a changed manifest identity: %s",
    (field) => {
      const f = fixture();
      expect(f.run("build").status).toBe(0);
      const manifest = f.read(".tmp-e2e-build.json");
      manifest.identity[field] = "changed";
      f.write(".tmp-e2e-build.json", manifest);
      expect(f.run("verify").status).not.toBe(0);
    },
  );

  it("rejects malformed evidence", () => {
    const f = fixture();
    expect(f.run("build").status).toBe(0);
    writeFileSync(join(f.cwd, ".tmp-e2e-build.json"), "{");
    expect(f.run("verify").status).not.toBe(0);
  });

  it("invalidates previous success before a failed build, without falling back to old output", () => {
    const f = fixture();
    expect(f.run("build").status).toBe(0);
    expect(f.run("build", { E2E_TEST_FAIL_BUILD: "1" }).status).toBe(1);
    expect(f.run("verify").status).not.toBe(0);
  });
});

describe("E2E setup workflow contract", () => {
  it.each(["ci", "e2e"])(
    "runs smoke, guarded build and tests on the same Linux runner in %s",
    (workflow) => {
      const text = readFileSync(`.github/workflows/${workflow}.yml`, "utf8");
      expect(text).toMatch(
        /run: bash scripts\/e2e-linux\.sh --shard=.+\/\$\{\{ env\.E2E_SHARD_COUNT \}\}/,
      );
      expect(text).toContain("persist-credentials: false");
      expect(text).not.toMatch(
        /nix-e2e|Cache E2E image|comparison-cache|continue-on-error|docker|podman|^ +container:|e2e-container\.sh/im,
      );
      const inner = readFileSync("scripts/e2e-container-inner.sh", "utf8");
      const linux = readFileSync("scripts/e2e-linux.sh", "utf8");
      expect(linux).toContain('bash scripts/e2e-container-inner.sh "$@"');
      expect(linux + inner).not.toMatch(/\b(docker|podman|sudo)\b/);
      expect(inner).toContain("measure fonts prepare_fonts");
      expect(inner).toContain(
        "measure browser pnpm exec playwright install --only-shell chromium",
      );
      expect(inner).toContain(
        "measure smoke node scripts/e2e-container-smoke.ts",
      );
      expect(inner.indexOf("measure smoke")).toBeLessThan(
        inner.indexOf("measure build"),
      );
      expect(inner).toContain("measure build node scripts/e2e-build.ts build");
      expect(inner).toContain("export YOSAN_FLOW_E2E_PREBUILT=1");
      expect(inner).toContain(
        'measure tests pnpm run test:e2e:worker "$@" --workers=1',
      );
      const outer = readFileSync("scripts/e2e-container.sh", "utf8");
      expect(outer).not.toMatch(/docker save|docker load|image.tar|gzip/);
      const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts;
      expect(scripts["test:e2e"]).toBe("bash scripts/e2e-container.sh");
      expect(scripts["test:e2e:worker"]).toBe(
        "svelte-kit sync && playwright test",
      );
    },
  );

  it("passes literal Linux arguments and CI identity without app or cloud secrets", () => {
    const cwd = mkdtempSync(join(tmpdir(), "e2e-linux-"));
    directories.push(cwd);
    mkdirSync(join(cwd, "scripts"));
    writeFileSync(
      join(cwd, "scripts/e2e-container-inner.sh"),
      "node -e 'console.log(JSON.stringify([process.env, process.argv.slice(1)]))' -- \"$@\"",
    );
    const args = ["--shard=2/2", "--grep", "budget $(exit 1)"];
    const [env, forwarded] = JSON.parse(
      execFileSync("bash", [resolve("scripts/e2e-linux.sh"), ...args], {
        cwd,
        encoding: "utf8",
        env: {
          PATH: process.env.PATH,
          GITHUB_RUN_ID: "123",
          GITHUB_TOKEN: "private",
          CLOUDFLARE_API_TOKEN: "private",
          VITE_TEST_SECRET: "private",
          YOSAN_FLOW_E2E_PREBUILT: "1",
        },
      }),
    );
    expect(forwarded).toEqual(args);
    expect(env).toMatchObject({
      GITHUB_RUN_ID: "123",
      TZ: "UTC",
      LANG: "C.UTF-8",
    });
    expect(env.YOSAN_FLOW_E2E_PREBUILT).toBeUndefined();
    expect(JSON.stringify(env)).not.toContain("private");
  });

  it("keeps local builds, isolated D1 and single-worker CI runs with no focused tests", () => {
    const config = resolve("playwright.config.ts");
    const load = (prebuilt: string) =>
      spawnSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `import config from ${JSON.stringify(config)}; console.log(JSON.stringify(config))`,
        ],
        {
          env: {
            ...process.env,
            CI: prebuilt ? "true" : "",
            YOSAN_FLOW_E2E_PREBUILT: prebuilt,
          },
          encoding: "utf8",
        },
      );
    for (const prebuilt of ["", "1"]) {
      const result = load(prebuilt);
      expect(result.status, result.stderr).toBe(0);
      const config = JSON.parse(result.stdout);
      expect(config.forbidOnly).toBe(Boolean(prebuilt));
      expect(config.workers).toBe(1);
      expect(config.fullyParallel).toBe(false);
      expect(config.webServer.reuseExistingServer).toBe(false);
      expect(config.webServer.command).toContain(
        "cf d1 migrations apply 00000000-0000-4000-8000-000000000000 --mode e2e --local --persist-to",
      );
      expect(config.webServer.command).toContain(
        "vite preview --mode e2e --host 127.0.0.1 --port 4173 --strictPort",
      );
      if (prebuilt) {
        expect(config.webServer.command).toContain(
          "scripts/e2e-build.ts verify",
        );
        expect(config.webServer.command).not.toContain("pnpm build:e2e");
        expect(config.webServer.command).not.toContain(
          "scripts/e2e-timing.ts start",
        );
      } else {
        expect(config.webServer.command).toContain(
          "scripts/e2e-timing.ts start",
        );
        expect(config.webServer.command).toContain("pnpm build:e2e");
      }
    }
  });
});
