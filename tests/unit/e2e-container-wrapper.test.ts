import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";

const fixtures: string[] = [];
function fixture(imageCached = true) {
  const cwd = mkdtempSync(join(process.cwd(), ".tmp-container-wrapper-"));
  fixtures.push(cwd);
  mkdirSync(join(cwd, "scripts"));
  mkdirSync(join(cwd, "tooling/ci/container"), { recursive: true });
  for (const file of [
    "scripts/e2e-container.sh",
    "scripts/e2e-container-config.ts",
    "scripts/e2e-font.ts",
    "tooling/ci/container/image.json",
    "tooling/ci/container/Dockerfile",
    "tooling/ci/container/fonts.conf",
    "tooling/ci/container/font.json",
    "pnpm-lock.yaml",
    ".node-version",
  ])
    copyFileSync(file, join(cwd, file));
  const fontBytes = Buffer.from("verified font fixture");
  const fontHash = createHash("sha256").update(fontBytes).digest("hex");
  const font = JSON.parse(
    readFileSync(join(cwd, "tooling/ci/container/font.json"), "utf8"),
  );
  writeFileSync(
    join(cwd, "tooling/ci/container/font.json"),
    JSON.stringify({ ...font, size: fontBytes.length, sha256: fontHash }),
  );
  mkdirSync(join(cwd, ".tmp-container-fonts"));
  const fontPath = join(cwd, `.tmp-container-fonts/${fontHash}.deb`);
  writeFileSync(fontPath, fontBytes);
  execFileSync("git", ["init", "--quiet"], { cwd });
  const bin = join(cwd, "bin");
  mkdirSync(bin);
  const docker = join(bin, "docker");
  writeFileSync(
    docker,
    `#!/usr/bin/env python3
import sys,json,os
if sys.argv[1:3]==['image','inspect']:
 if os.environ['MOCK_IMAGE_CACHED']=='false' and not os.path.exists('image-built'):sys.exit(1)
 print('sha256:fixture');sys.exit(0)
if sys.argv[1]=='pull':sys.exit(0)
if sys.argv[1]=='build':open('image-built','w').write(json.dumps(sys.argv[1:]));sys.exit(0)
if sys.argv[1]=='run':
 open('docker-args.json','w').write(json.dumps(sys.argv[1:]))
 open('docker-config.json','w').write(json.dumps(os.environ.get('DOCKER_CONFIG')))
 sys.exit(0)
sys.exit(7)
`,
  );
  chmodSync(docker, 0o755);
  return {
    cwd,
    fontPath,
    fontBytes,
    run: (args: string[], environment: NodeJS.ProcessEnv = {}) =>
      spawnSync("bash", ["scripts/e2e-container.sh", ...args], {
        cwd,
        encoding: "utf8",
        env: {
          ...process.env,
          HTTP_PROXY: undefined,
          HTTPS_PROXY: undefined,
          NO_PROXY: undefined,
          NODE_USE_ENV_PROXY: undefined,
          MOCK_IMAGE_CACHED: String(imageCached),
          ...environment,
          PATH: `${bin}:${process.env.PATH}`,
          CLOUDFLARE_API_TOKEN: "secret-fixture-not-forwarded",
          VITE_TEST_SECRET: "another-secret-not-forwarded",
        },
      }),
  };
}
afterEach(() => {
  for (const cwd of fixtures.splice(0))
    rmSync(cwd, { recursive: true, force: true });
});
it.each([
  { HTTP_PROXY: "http://proxy.example:8080" },
  { HTTPS_PROXY: "http://proxy.example:8080" },
  {
    HTTP_PROXY: "http://proxy.example:8080",
    HTTPS_PROXY: "http://proxy.example:8080",
    NO_PROXY: "localhost,127.0.0.1",
  },
  { HTTPS_PROXY: "http://proxy.example:8080", NODE_USE_ENV_PROXY: "0" },
  { HTTP_PROXY: "http://proxy.example:8080", NODE_USE_ENV_PROXY: "1" },
])(
  "enables container native fetch for forwarded proxies: %j",
  (environment) => {
    const f = fixture();
    const result = f.run([], environment);
    expect(result.status, result.stderr).toBe(0);
    const args: string[] = JSON.parse(
      readFileSync(join(f.cwd, "docker-args.json"), "utf8"),
    );
    expect(args.filter((arg) => arg.startsWith("NODE_USE_ENV_PROXY"))).toEqual([
      "NODE_USE_ENV_PROXY=1",
    ]);
    for (const key of Object.keys(environment).filter(
      (key) => key !== "NODE_USE_ENV_PROXY",
    ))
      expect(args).toContain(key);
  },
);
it.each([{}, { NO_PROXY: "localhost" }, { HTTP_PROXY: "", HTTPS_PROXY: "" }])(
  "does not activate native fetch without a proxy URL: %j",
  (environment) => {
    const f = fixture();
    expect(f.run([], environment).status).toBe(0);
    const args: string[] = JSON.parse(
      readFileSync(join(f.cwd, "docker-args.json"), "utf8"),
    );
    expect(args.some((arg) => arg.startsWith("NODE_USE_ENV_PROXY"))).toBe(
      false,
    );
  },
);
it("preserves an explicit host proxy flag when no proxy URL is forwarded", () => {
  const f = fixture();
  expect(f.run([], { NODE_USE_ENV_PROXY: "1" }).status).toBe(0);
  const args: string[] = JSON.parse(
    readFileSync(join(f.cwd, "docker-args.json"), "utf8"),
  );
  expect(args.filter((arg) => arg.startsWith("NODE_USE_ENV_PROXY"))).toEqual([
    "NODE_USE_ENV_PROXY",
  ]);
});

it("passes filters literally, supports a full local suite and excludes cloud/app credentials", () => {
  const f = fixture();
  const pattern = "budget $(touch should-not-execute)";
  const result = f.run(["--shard=1/2", "--grep", pattern]);
  expect(result.status, result.stderr).toBe(0);
  const args: string[] = JSON.parse(
    readFileSync(join(f.cwd, "docker-args.json"), "utf8"),
  );
  expect(args).toContain(
    `type=bind,src=${f.cwd}/.tmp-container-modules,dst=/work/yosan-flow/node_modules`,
  );
  expect(args.slice(-5)).toEqual([
    "bash",
    "scripts/e2e-container-inner.sh",
    "--shard=1/2",
    "--grep",
    pattern,
  ]);
  expect(args.join(" ")).not.toMatch(
    /CLOUDFLARE_API_TOKEN|VITE_TEST_SECRET|secret-fixture|another-secret/,
  );
  expect(f.run([]).status).toBe(0);
});
it("reports a failed cleanup even after a successful container run", () => {
  const f = fixture();
  const rm = join(f.cwd, "bin/rm");
  writeFileSync(
    rm,
    '#!/bin/sh\nif [ -f docker-args.json ]; then exit 1; fi\nexec /bin/rm "$@"\n',
  );
  chmodSync(rm, 0o755);
  expect(f.run([]).status).toBe(1);
  expect(
    JSON.parse(
      readFileSync(join(f.cwd, ".tmp-container-e2e/total-timing.json"), "utf8"),
    ).status,
  ).toBe(1);
});

it("rejects local env before invoking Docker without leaking its value", () => {
  const f = fixture();
  writeFileSync(join(f.cwd, ".dev.vars"), "private-value-never-log");
  const result = f.run([]);
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("clean worktree");
  expect(result.stderr).not.toContain("private-value-never-log");
});

it("builds a cold image from only the verified package and tool configuration", () => {
  const f = fixture(false);
  const result = f.run([], { DOCKER_CONFIG: "/fixture-docker-config" });
  expect(result.status, result.stderr).toBe(0);
  expect(
    readFileSync(join(f.cwd, ".tmp-container-e2e/image-context/font.deb")),
  ).toEqual(f.fontBytes);
  expect(
    JSON.parse(
      readFileSync(join(f.cwd, ".tmp-container-e2e/fonts-timing.json"), "utf8"),
    ).status,
  ).toBe(0);
  expect(
    JSON.parse(readFileSync(join(f.cwd, "docker-config.json"), "utf8")),
  ).toBe("/fixture-docker-config");
});

it("does not build or run after a corrupt cached font", () => {
  const f = fixture(false);
  writeFileSync(f.fontPath, Buffer.alloc(f.fontBytes.length));
  const result = f.run([]);
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("Font package integrity mismatch");
  expect(() => readFileSync(join(f.cwd, "image-built"))).toThrow();
  expect(() => readFileSync(join(f.cwd, "docker-args.json"))).toThrow();
});
