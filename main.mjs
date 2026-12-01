// aisourceoftruth/publish action entrypoint. Hashes each matched artifact, builds a
// provenance record, signs it, and POSTs it through the public front door
// (the same @aisourceoftruth/sdk path every publisher uses; no private ingest exists).
//
// The SDK is vendored as vendor/sdk.js (scripts/build-action.mjs), so this
// directory runs on its own: it is mirrored unchanged to the aisourceoftruth/publish
// repo (scripts/mirror-action.mjs). Imports stay inside this directory.

import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { AisotClient, sha256Hex } from "./vendor/sdk.js";

/** Expand newline-separated globs (simple * wildcards, ** for depth) against
 *  a root directory. No dependency; enough for artifact lists. */
export function matchPaths(root, patterns) {
  const all = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        if (entry !== "node_modules" && entry !== ".git") walk(full);
      } else {
        all.push(full.slice(root.length + 1).split(sep).join("/"));
      }
    }
  };
  walk(root);
  const regexes = patterns
    .split("\n")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000/g, ".*")}$`));
  return all.filter((f) => regexes.some((r) => r.test(f)));
}

/** Publish provenance records for the matched files. Injectable for tests. */
export async function run({ root, env, fetchImpl, log = console.log } = {}) {
  const origin = env.AISOT_ORIGIN || "https://aisourceoftruth.com";
  const files = matchPaths(root, env.AISOT_PATHS || "");
  if (files.length === 0) throw new Error(`aisot publish: no files match paths:\n${env.AISOT_PATHS}`);

  const client = new AisotClient({
    origin,
    keyId: env.AISOT_KEY_ID,
    privateJwk: JSON.parse(env.AISOT_PRIVATE_JWK),
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
  });
  await client.authenticate(env.AISOT_CLIENT_ID, env.AISOT_CLIENT_SECRET);
  const creator = env.AISOT_CREATOR || (env.AISOT_KEY_ID || "").split("#")[0];

  const records = [];
  for (const file of files) {
    const bytes = readFileSync(join(root, file));
    const record = client.provenanceRecord({
      artifactDigest: await sha256Hex(bytes),
      artifactType: "application/octet-stream",
      creator,
      model: env.AISOT_MODEL || "ci",
    });
    const out = await client.publish(record);
    records.push({ path: file, digest: out.digest, url: out.url });
    log(`[aisot] attested ${file} -> ${out.url}`);
  }
  return records;
}

// GitHub Actions invocation (skipped under `node --test` imports).
if (process.argv[1] && process.argv[1].endsWith("main.mjs")) {
  const records = await run({ root: process.cwd(), env: process.env });
  if (process.env.GITHUB_OUTPUT) {
    writeFileSync(process.env.GITHUB_OUTPUT, `records=${JSON.stringify(records)}\n`, { flag: "a" });
  }
}
