// `npm run generate [-- --only <id>[,<id>...]] [-- --add-versions]`
//
// Regenerates descriptors/** and index.json from manifest.edn, the overlays and
// the pinned toolchain (architecture section 6.1, ADR 0014):
//   1. checks that manifest entries and overlays match;
//   2. installs the emitter pinned in toolchain/emitter.edn into the root node_modules;
//   3. sparse-checks out each spec commit into .specs/;
//   4. runs `tsp compile <id>/client.tsp --config tspconfig.yaml` per service, passing
//      the manifest fields and the overlay's path and git blob SHA as emitter options;
//   5. writes the manifest's api-versions to descriptors/<id>/ and rebuilds index.json.
// --add-versions appends api-versions the spec declares but the manifest lacks.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ensureEmitter, warnToolchainDrift } from "./emitter.mjs";
import { verify, writeIndex } from "./index.mjs";
import {
  checkLayout,
  checkoutSpecs,
  DESCRIPTORS,
  EMITTER_NAME,
  gitBlob,
  loadManifest,
  log,
  overlayPath,
  readJson,
  ROOT,
  run,
  SPECS,
  UserError,
  warn,
  writeManifest,
} from "./lib.mjs";
import { main } from "./main.mjs";

const OUT = join(ROOT, ".tsp-output");

function tspCli() {
  const pkg = join(ROOT, "node_modules", "@typespec", "compiler");
  const bin = readJson(join(pkg, "package.json")).bin;
  return join(pkg, typeof bin === "string" ? bin : bin.tsp);
}

/** Compiles one overlay with api-version=all; returns emitted files by api-version. */
function compile(service) {
  const overlay = overlayPath(service.id);
  const out = join(OUT, service.id);
  rmSync(out, { recursive: true, force: true });
  const opt = (k, v) => ["--option", `${EMITTER_NAME}.${k}=${v}`];
  log(`compiling ${overlay}`);
  run(process.execPath, [
    tspCli(),
    "compile",
    overlay,
    "--config",
    "tspconfig.yaml",
    "--emit",
    EMITTER_NAME,
    ...opt("emitter-output-dir", out),
    ...opt("service-id", service.id),
    ...opt("api-version", "all"),
    ...opt("spec-repo", service.repo),
    ...opt("spec-commit", service.commit),
    ...opt("spec-directory", service.directory),
    ...(service.resourceProviderNamespace ? opt("resource-provider-namespace", service.resourceProviderNamespace) : []),
    ...opt("overlay-path", overlay),
    ...opt("overlay-git-blob", gitBlob(overlay)),
  ]);
  const dir = join(out, service.id);
  const files = new Map();
  for (const f of existsSync(dir) ? readdirSync(dir) : []) files.set(f.replace(/\.json$/, ""), readFileSync(join(dir, f)));
  if (!files.size) throw new UserError(`${overlay} emitted no descriptors`);
  return files;
}

main(() => {
  const args = process.argv.slice(2);
  const onlyArg = args.includes("--only") ? args[args.indexOf("--only") + 1] : undefined;
  const addVersions = args.includes("--add-versions");
  const manifest = loadManifest();
  const only = onlyArg ? new Set(onlyArg.split(",")) : undefined;
  for (const id of only ?? []) if (!manifest.services.some((s) => s.id === id)) throw new UserError(`--only: unknown service ${id}`);
  const entrypoints = checkLayout(manifest);
  const pin = ensureEmitter();
  warnToolchainDrift(pin);

  const selected = manifest.services.filter((s) => !only || only.has(s.id));
  const groups = new Map();
  for (const s of selected) {
    const key = `${s.repo}@${s.commit}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  for (const services of groups.values()) {
    const { repo, commit } = services[0];
    checkoutSpecs(
      repo,
      commit,
      services.flatMap((s) => [s.directory, ...s.additionalDirectories]),
    );
    for (const s of services) {
      // ADR 0014 decision 8: entrypoint drift is a warning, never an error.
      if (entrypoints.get(s.id) === "main.tsp" && existsSync(join(SPECS, s.directory, "client.tsp")))
        warn(`${overlayPath(s.id)} imports main.tsp but ${s.directory}/client.tsp exists at ${commit.slice(0, 12)}; import client.tsp instead`);
      const emitted = compile(s);
      const missing = s.apiVersions.filter((v) => !emitted.has(v));
      if (missing.length)
        throw new UserError(`${s.id}: the spec does not declare api-versions ${missing.join(", ")} (declared: ${[...emitted.keys()].join(", ")})`);
      const extra = [...emitted.keys()].filter((v) => !s.apiVersions.includes(v));
      if (extra.length && addVersions) {
        s.apiVersions = [...s.apiVersions, ...extra];
        log(`${s.id}: added api-versions ${extra.join(", ")}`);
        if (process.env.BUMP_SUMMARY) appendFileSync(process.env.BUMP_SUMMARY, `- \`${s.id}\`: added api-versions ${extra.join(", ")}\n`);
      } else if (extra.length) {
        warn(`${s.id}: the spec also declares api-versions ${extra.join(", ")}, which manifest.edn does not list`);
      }
      const dir = join(DESCRIPTORS, s.id);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      for (const v of s.apiVersions) writeFileSync(join(dir, `${v}.json`), emitted.get(v));
      log(`${s.id}: wrote ${s.apiVersions.length} descriptors`);
    }
  }
  if (addVersions) writeManifest(manifest);
  // Drop descriptors of services no longer in the manifest.
  const ids = new Set(manifest.services.map((s) => s.id));
  for (const id of existsSync(DESCRIPTORS) ? readdirSync(DESCRIPTORS) : [])
    if (!ids.has(id)) rmSync(join(DESCRIPTORS, id), { recursive: true, force: true });
  rmSync(OUT, { recursive: true, force: true });
  writeIndex(manifest);
  verify(manifest);
});
