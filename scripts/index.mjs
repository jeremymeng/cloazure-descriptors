// Index and consistency checks that need no Node toolchain: `npm run verify`.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkLayout, DESCRIPTORS, gitBlob, INDEX, loadManifest, log, RESOURCE_PROVIDER_NAMESPACE, sha256, UserError } from "./lib.mjs";

export const INDEX_VERSION = 1;

/**
 * index.json: { "index-version": 1, "services": { <id>: { "api-versions": {
 * <version>: { "path": "descriptors/<id>/<version>.json", "sha256": <hex> } } } } }
 * with keys sorted, so it changes only when a descriptor does.
 */
export function buildIndex(manifest) {
  const services = {};
  for (const s of [...manifest.services].sort((a, b) => a.id.localeCompare(b.id))) {
    const versions = {};
    for (const v of [...s.apiVersions].sort()) {
      const path = `descriptors/${s.id}/${v}.json`;
      const file = join(DESCRIPTORS, s.id, `${v}.json`);
      if (!existsSync(file)) throw new UserError(`${path} is missing; run \`npm run generate\``);
      versions[v] = { path, sha256: sha256(readFileSync(file)) };
    }
    services[s.id] = { "api-versions": versions };
  }
  return `${JSON.stringify({ "index-version": INDEX_VERSION, services }, null, 2)}\n`;
}

export const writeIndex = (manifest) => writeFileSync(INDEX, buildIndex(manifest));

/**
 * Every descriptor needs a valid service.resource-provider-namespace: the manifest's
 * value when it sets one, else the overlay's @@clientOption or the spec's @armProviderNamespace.
 */
export function namespaceErrors(service, path, descriptor) {
  const have = descriptor.service?.["resource-provider-namespace"];
  if (have === undefined) return [`${path} has no service.resource-provider-namespace`];
  if (typeof have !== "string" || !RESOURCE_PROVIDER_NAMESPACE.test(have))
    return [`${path} has an invalid service.resource-provider-namespace ${JSON.stringify(have)}`];
  const want = service.resourceProviderNamespace;
  if (want !== undefined && have !== want) return [`${path} has resource-provider-namespace ${have}, manifest says ${want}`];
  return [];
}

/** Fails when the layout, descriptors/ and index.json disagree with manifest.edn. */
export function verify(manifest = loadManifest()) {
  checkLayout(manifest);
  const errors = [];
  const expected = new Set(manifest.services.flatMap((s) => s.apiVersions.map((v) => `${s.id}/${v}.json`)));
  if (existsSync(DESCRIPTORS)) {
    for (const id of readdirSync(DESCRIPTORS)) {
      for (const f of readdirSync(join(DESCRIPTORS, id))) {
        if (!expected.has(`${id}/${f}`)) errors.push(`descriptors/${id}/${f} is not listed in manifest.edn`);
      }
    }
  }
  for (const s of manifest.services) {
    for (const v of s.apiVersions) {
      const file = join(DESCRIPTORS, s.id, `${v}.json`);
      if (!existsSync(file)) {
        errors.push(`descriptors/${s.id}/${v}.json is missing`);
        continue;
      }
      const d = JSON.parse(readFileSync(file, "utf8"));
      const p = d.provenance ?? {};
      const want = { id: s.id, "api-version": v, "spec-repo": s.repo, "spec-commit": s.commit, "spec-directory": s.directory };
      const have = {
        id: d.service?.id,
        "api-version": d.service?.["api-version"],
        "spec-repo": p["spec-repo"],
        "spec-commit": p["spec-commit"],
        "spec-directory": p["spec-directory"],
      };
      for (const k of Object.keys(want))
        if (want[k] !== have[k]) errors.push(`descriptors/${s.id}/${v}.json has ${k} ${have[k]}, manifest says ${want[k]}`);
      errors.push(...namespaceErrors(s, `descriptors/${s.id}/${v}.json`, d));
      if (p.overlay?.path !== `${s.id}/client.tsp`)
        errors.push(`descriptors/${s.id}/${v}.json provenance.overlay.path is ${p.overlay?.path}`);
      else if (p.overlay["git-blob"] !== gitBlob(p.overlay.path))
        errors.push(`descriptors/${s.id}/${v}.json was generated from another version of ${p.overlay.path}`);
    }
  }
  if (errors.length) throw new UserError(`verify failed:\n  ${errors.join("\n  ")}`);
  const index = existsSync(INDEX) ? readFileSync(INDEX, "utf8") : "";
  if (index !== buildIndex(manifest)) throw new UserError("index.json is stale; run `npm run generate`");
  log(`verified ${expected.size} descriptors for ${manifest.services.length} services`);
}
