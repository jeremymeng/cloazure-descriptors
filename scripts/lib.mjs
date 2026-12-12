// Shared helpers for the cloazure-descriptors generator (ADR 0014 layout).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Keyword, printEdn, readEdn } from "./edn.mjs";

export const ROOT = resolve(import.meta.dirname, "..");
export const MANIFEST = join(ROOT, "manifest.edn");
export const EMITTER_PIN = join(ROOT, "toolchain", "emitter.edn");
export const SPECS = join(ROOT, ".specs");
export const TOOLCHAIN = join(ROOT, ".toolchain");
export const DESCRIPTORS = join(ROOT, "descriptors");
export const INDEX = join(ROOT, "index.json");
export const EMITTER_NAME = "@cloazure/typespec-emitter";

const SERVICE_ID = /^[a-z0-9]+([.-][a-z0-9]+)*$/;
const SHA = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
export const RESOURCE_PROVIDER_NAMESPACE = /^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)+$/;
// Top-level directories that are never overlays.
const RESERVED = new Set(["descriptors", "toolchain", "scripts", "node_modules", ".specs", ".toolchain", ".github", ".git"]);

const gha = !!process.env.GITHUB_ACTIONS;
export const log = (msg) => console.log(msg);
export function warn(msg) {
  console.log(gha ? `::warning::${msg}` : `warning: ${msg}`);
}
export class UserError extends Error {}

/** Runs a command, inheriting output unless `capture` is set; throws on failure. */
export function run(cmd, args, { cwd = ROOT, capture = false, allowFail = false } = {}) {
  // npm is a .cmd shim on Windows, which spawn can only run through a shell.
  const shell = process.platform === "win32" && cmd === "npm";
  const quoted = shell ? args.map((a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)) : args;
  const r = spawnSync(cmd, quoted, { cwd, shell, encoding: "utf8", stdio: capture ? "pipe" : "inherit" });
  if (r.error) throw r.error;
  if (r.status !== 0 && !allowFail) {
    throw new UserError(`${cmd} ${args.join(" ")} failed (exit ${r.status})${capture ? `\n${r.stderr}` : ""}`);
  }
  return capture ? r.stdout.trim() : r.status;
}

export const git = (cwd, ...args) => run("git", ["-C", cwd, ...args], { capture: true });

function str(value, what) {
  if (typeof value !== "string" || !value) throw new UserError(`${what} must be a non-empty string`);
  return value;
}

function directory(value, what) {
  str(value, what);
  if (value.startsWith("/") || value.endsWith("/") || value.split("/").some((s) => s === "" || s === "." || s === ".."))
    throw new UserError(`${what} must be a relative "/"-separated path without "." or ".." segments: ${value}`);
  return value;
}

/** Validates a resource provider namespace such as `Microsoft.KeyVault`. */
export function resourceProviderNamespace(value, what) {
  if (typeof value !== "string" || !RESOURCE_PROVIDER_NAMESPACE.test(value))
    throw new UserError(`${what} must be a dotted resource provider namespace of two or more alphanumeric segments (e.g. Microsoft.KeyVault): ${JSON.stringify(value)}`);
  return value;
}

/** Reads and validates manifest.edn into plain objects. */
export const loadManifest = () => parseManifest(readFileSync(MANIFEST, "utf8"));

/** Parses and validates manifest.edn text into plain objects. */
export function parseManifest(text) {
  const data = readEdn(text, "manifest.edn");
  if (!data || !Array.isArray(data.services)) throw new UserError("manifest.edn must be a map with a :services vector");
  const seen = new Set();
  const services = data.services.map((e, n) => {
    const where = `manifest.edn service ${n} (${e?.id ?? "?"})`;
    const id = str(e?.id, `${where} :id`);
    if (!SERVICE_ID.test(id)) throw new UserError(`${where} :id must be dotted lower-case`);
    if (seen.has(id)) throw new UserError(`manifest.edn lists ${id} twice`);
    seen.add(id);
    if (!(e.source instanceof Keyword) || e.source.name !== "typespec") throw new UserError(`${where} :source must be :typespec`);
    const spec = e.spec ?? {};
    const repo = str(spec.repo, `${where} :spec :repo`);
    if (!REPO.test(repo)) throw new UserError(`${where} :spec :repo must be owner/name`);
    const commit = str(spec.commit, `${where} :spec :commit`);
    if (!SHA.test(commit)) throw new UserError(`${where} :spec :commit must be a 40-hex lower-case SHA`);
    const dir = directory(spec.directory, `${where} :spec :directory`);
    const extra = (spec["additional-directories"] ?? []).map((d) => directory(d, `${where} :spec :additional-directories`));
    const versions = e["api-versions"];
    if (!Array.isArray(versions) || !versions.length || versions.some((v) => typeof v !== "string" || !v))
      throw new UserError(`${where} :api-versions must be a non-empty vector of strings`);
    if (new Set(versions).size !== versions.length) throw new UserError(`${where} :api-versions has duplicates`);
    const service = { id, repo, commit, directory: dir, additionalDirectories: extra, apiVersions: versions };
    // Data-plane services set it unless their overlay uses @@clientOption; ARM services omit it
    // and the emitter derives it from @armProviderNamespace.
    if (e["resource-provider-namespace"] !== undefined)
      service.resourceProviderNamespace = resourceProviderNamespace(e["resource-provider-namespace"], `${where} :resource-provider-namespace`);
    return service;
  });
  return { services };
}

const MANIFEST_HEADER = `;; Services generated into descriptors/ (architecture section 6.1, ADR 0014).
;; Each entry needs an overlay <id>/client.tsp; \`npm run onboard\` writes both.
;; :api-versions lists the versions to publish; the scheduled bump check adds new ones.
;; :resource-provider-namespace is set for data-plane services unless their overlay declares it
;; with @@clientOption; ARM services omit it and the emitter derives it from @armProviderNamespace.
`;

/** Writes manifest.edn in canonical form (entries sorted by id). */
export const writeManifest = (manifest) => writeFileSync(MANIFEST, formatManifest(manifest));

/** manifest.edn text in canonical form (entries sorted by id). */
export function formatManifest({ services }) {
  const entries = [...services]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((s) => ({
      id: s.id,
      source: new Keyword("typespec"),
      spec: {
        repo: s.repo,
        commit: s.commit,
        directory: s.directory,
        "additional-directories": s.additionalDirectories?.length ? s.additionalDirectories : undefined,
      },
      "resource-provider-namespace": s.resourceProviderNamespace,
      "api-versions": s.apiVersions,
    }));
  return `${MANIFEST_HEADER}${printEdn({ services: entries })}\n`;
}

/** Reads toolchain/emitter.edn: the cloazure commit the emitter is built from and its packed sha256. */
export function loadEmitterPin() {
  const e = readEdn(readFileSync(EMITTER_PIN, "utf8"), "toolchain/emitter.edn");
  const repo = str(e?.repo, "toolchain/emitter.edn :repo");
  if (!REPO.test(repo)) throw new UserError("toolchain/emitter.edn :repo must be owner/name");
  const commit = str(e.commit, "toolchain/emitter.edn :commit");
  if (!SHA.test(commit)) throw new UserError("toolchain/emitter.edn :commit must be a 40-hex lower-case SHA");
  const pin = { repo, commit, directory: directory(e.directory, "toolchain/emitter.edn :directory") };
  if (e.sha256 !== undefined) {
    const sha = str(e.sha256, "toolchain/emitter.edn :sha256");
    if (!SHA256.test(sha)) throw new UserError("toolchain/emitter.edn :sha256 must be the 64-hex lower-case sha256 of the packed emitter");
    pin.sha256 = sha;
  }
  return pin;
}

export const overlayPath = (id) => `${id}/client.tsp`;

/** The `.specs` imports of an overlay, without the `../.specs/` prefix. */
export function specImports(text) {
  return [...text.matchAll(/^\s*import\s+"\.\.\/\.specs\/([^"]+)"\s*;/gm)].map((m) => m[1]);
}

/**
 * ADR 0014 decision 6: every manifest entry has an overlay, every overlay has an
 * entry, and each overlay imports exactly `<spec-directory>/{client,main}.tsp`.
 * Returns the imported entrypoint file name per service id.
 */
export function checkLayout(manifest) {
  const errors = [];
  const ids = new Set(manifest.services.map((s) => s.id));
  for (const name of readdirSync(ROOT)) {
    if (RESERVED.has(name) || !statSync(join(ROOT, name)).isDirectory()) continue;
    if (existsSync(join(ROOT, name, "client.tsp")) && !ids.has(name))
      errors.push(`${overlayPath(name)} has no manifest.edn entry`);
  }
  const entrypoints = new Map();
  for (const s of manifest.services) {
    const file = join(ROOT, overlayPath(s.id));
    if (!existsSync(file)) {
      errors.push(`manifest.edn entry ${s.id} has no overlay ${overlayPath(s.id)}`);
      continue;
    }
    const imports = specImports(readFileSync(file, "utf8"));
    const allowed = ["client.tsp", "main.tsp"].map((f) => `${s.directory}/${f}`);
    if (imports.length !== 1 || !allowed.includes(imports[0])) {
      errors.push(
        `${overlayPath(s.id)} must import exactly one of ${allowed.map((a) => `"../.specs/${a}"`).join(" or ")}; found ${
          imports.length ? imports.map((i) => `"../.specs/${i}"`).join(", ") : "none"
        }`,
      );
      continue;
    }
    entrypoints.set(s.id, imports[0].slice(s.directory.length + 1));
  }
  if (errors.length) throw new UserError(`layout errors:\n  ${errors.join("\n  ")}`);
  return entrypoints;
}

/**
 * SHA-1 git blob id (`git hash-object` in a SHA-1 repository) of a file's committed
 * form: CRLF becomes LF, as `* text=auto eol=lf` does on commit. Computed here rather
 * than with git because the descriptor contract requires a 40-hex SHA-1 blob id
 * while this repository uses the SHA-256 object format.
 */
export function gitBlob(rel) {
  let bytes = readFileSync(join(ROOT, rel));
  if (!bytes.includes(0)) bytes = Buffer.from(bytes.toString("latin1").replace(/\r\n/g, "\n"), "latin1");
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * Makes `.specs/` a sparse (cone), blobless, depth-1 checkout of `repo` at
 * `commit` with `directories` (ADR 0014 decision 4). A no-op when it already is.
 */
export function checkoutSpecs(repo, commit, directories) {
  const dirs = [...new Set(directories)].sort();
  const remote = `https://github.com/${repo}.git`;
  const current = () => {
    if (!existsSync(join(SPECS, ".git"))) return false;
    try {
      const sparse = git(SPECS, "sparse-checkout", "list").split("\n").filter(Boolean).sort();
      return (
        git(SPECS, "remote", "get-url", "origin") === remote &&
        git(SPECS, "rev-parse", "HEAD") === commit &&
        sparse.join("\n") === dirs.join("\n")
      );
    } catch {
      return false;
    }
  };
  if (!current()) {
    if (!existsSync(join(SPECS, ".git"))) {
      run("git", ["init", "--quiet", SPECS]);
      git(SPECS, "remote", "add", "origin", remote);
    }
    git(SPECS, "remote", "set-url", "origin", remote);
    git(SPECS, "sparse-checkout", "set", "--cone", ...dirs);
    git(SPECS, "fetch", "--quiet", "--depth", "1", "--filter=blob:none", "origin", commit);
    git(SPECS, "checkout", "--quiet", "--force", "FETCH_HEAD");
    if (!current()) throw new UserError(`.specs is not at ${repo}@${commit} with ${dirs.join(", ")}`);
  }
  // A node_modules inside .specs would shadow the root toolchain (ADR 0014 decision 4).
  if (existsSync(join(SPECS, "node_modules"))) throw new UserError(".specs/node_modules must not exist");
  log(`.specs at ${repo}@${commit}: ${dirs.join(", ")}`);
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
export const installedVersion = (name) => {
  const p = join(ROOT, "node_modules", name, "package.json");
  return existsSync(p) ? readJson(p).version : undefined;
};

/** Root package.json dependencies: the pinned TypeSpec toolchain. */
export const toolchainPackages = () => Object.keys(readJson(join(ROOT, "package.json")).dependencies ?? {}).sort();

export { readJson };
