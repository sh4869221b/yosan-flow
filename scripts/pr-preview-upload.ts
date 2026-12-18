import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";
import { lookup } from "mrmime";
import parent from "../tooling/pr-preview/cloudflare.config.ts";
import { request } from "./pr-preview-api.ts";
import { workerName } from "./pr-preview-policy.ts";

const rules = ["_headers", "_redirects"];

function collectAssets(directory: string) {
  const files = new Map<string, File>();
  const manifest: Record<string, { hash: string; size: number }> = {};
  for (const entry of readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const key = path.slice(directory.length);
    if (rules.includes(key.slice(1)) || key === "/.assetsignore") continue;
    const bytes = readFileSync(path);
    // The Workers asset upload protocol requires a content ID of at most 32 hex digits.
    const hash = createHash("blake2s256")
      .update(bytes)
      .update(extname(path))
      .digest("hex")
      .slice(0, 32);
    manifest[key] = { hash, size: bytes.length };
    files.set(
      hash,
      new File([bytes.toString("base64")], hash, {
        type: lookup(path) ?? "application/octet-stream",
      }),
    );
  }
  return { files, manifest };
}

async function uploadAssets(accountPath: string, directory: string) {
  const { files, manifest } = collectAssets(directory);
  const session = await request(
    `${accountPath}/workers/scripts/${workerName}/assets-upload-session`,
    "POST",
    { manifest },
  );
  assert(
    session.jwt && Array.isArray(session.buckets),
    "Invalid asset upload session",
  );
  if (!session.buckets.length) return session.jwt;
  let completed;
  for (const bucket of session.buckets) {
    const form = new FormData();
    for (const hash of bucket) {
      const file = files.get(hash);
      assert(file, "Asset missing from Preview input");
      form.append(hash, file);
    }
    const result = await request(
      `${accountPath}/workers/assets/upload?base64=true`,
      "POST",
      form,
      [],
      session.jwt,
    );
    completed = result.jwt;
  }
  assert(completed, "Incomplete asset upload");
  return completed;
}

export async function deploymentForm(
  accountPath: string,
  inputDir: string,
  databaseId: string,
) {
  assert(
    parent.worker.name === workerName &&
      parent.worker.workersDev === false &&
      parent.worker.previewUrls === true,
    "Invalid Preview parent",
  );
  const directory = join(inputDir, "assets");
  const form = new FormData();
  const main = "_worker.js";
  form.append(
    "files",
    new File([readFileSync(join(inputDir, "worker", main))], main, {
      type: "application/javascript+module",
    }),
  );
  for (const name of rules) {
    const path = join(directory, name);
    if (existsSync(path))
      form.append(
        "files",
        new File([readFileSync(path)], name, { type: "text/plain" }),
      );
  }
  form.set(
    "metadata",
    JSON.stringify({
      main_module: main,
      compatibility_date: parent.worker.compatibilityDate,
      compatibility_flags: parent.worker.compatibilityFlags,
      annotations: { "workers/commit_sha": process.env.PR_SHA },
      assets: { jwt: await uploadAssets(accountPath, directory) },
      env: {
        DB: { type: "d1", database_id: databaseId },
        ASSETS: { type: "assets" },
      },
    }),
  );
  return form;
}
