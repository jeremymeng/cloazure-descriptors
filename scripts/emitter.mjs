// Builds the emitter at the cloazure commit pinned in toolchain/emitter.edn and
// installs its packed tarball into the root node_modules (ADR 0014 decision 4).
// The tarball is installed after `npm ci`, not recorded in package-lock.json, so
// the lockfile pins only public npm packages that W3.6 can `npm ci` anywhere.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  EMITTER_NAME,
  git,
  installedVersion,
  loadEmitterPin,
  log,
  readJson,
  ROOT,
  run,
  sha256,
  TOOLCHAIN,
  toolchainPackages,
  UserError,
  warn,
} from "./lib.mjs";

const MARKER = join(ROOT, "node_modules", ".cloazure-emitter.json");

export const emitterTarball = (commit) => join(TOOLCHAIN, `cloazure-typespec-emitter-${commit}.tgz`);
// The emitter's own lockfile, kept beside the tarball for the drift warning.
const emitterLock = (commit) => join(TOOLCHAIN, `cloazure-typespec-emitter-${commit}.package-lock.json`);

/** Sparse, blobless checkout of the pinned emitter directory under .toolchain/. */
function checkoutEmitter({ repo, commit, directory }) {
  const src = join(TOOLCHAIN, `src-${commit}`);
  if (!existsSync(join(src, ".git"))) {
    rmSync(src, { recursive: true, force: true });
    mkdirSync(src, { recursive: true });
    run("git", ["init", "--quiet", src]);
    git(src, "remote", "add", "origin", `https://github.com/${repo}.git`);
    git(src, "sparse-checkout", "set", "--cone", directory);
    git(src, "fetch", "--quiet", "--depth", "1", "--filter=blob:none", "origin", commit);
    git(src, "checkout", "--quiet", "--force", "FETCH_HEAD");
  }
  if (git(src, "rev-parse", "HEAD") !== commit) throw new UserError(`${src} is not at ${commit}`);
  return join(src, directory);
}

/**
 * Builds and packs the emitter at the pinned commit; reuses an existing tarball.
 * Fails unless the tarball's sha256 is the pinned :sha256, which cloazure's
 * direct `.tsp` loading verifies downloaded release tarballs against.
 */
export function buildEmitter(pin = loadEmitterPin()) {
  const tgz = emitterTarball(pin.commit);
  if (!existsSync(tgz)) {
    const dir = checkoutEmitter(pin);
    log(`building ${EMITTER_NAME} from ${pin.repo}@${pin.commit}`);
    run("npm", ["ci", "--no-audit", "--no-fund"], { cwd: dir });
    run("npm", ["run", "build"], { cwd: dir });
    copyFileSync(join(dir, "package-lock.json"), emitterLock(pin.commit));
    packEmitter(dir, tgz);
  }
  const actual = sha256(readFileSync(tgz));
  if (!pin.sha256) {
    warn(`toolchain/emitter.edn has no :sha256; the packed emitter's is ${actual}`);
  } else if (actual !== pin.sha256) {
    throw new UserError(
      `the packed emitter's sha256 is ${actual} but toolchain/emitter.edn :sha256 is ${pin.sha256}; ` +
        "set :sha256 to the new value when bumping :commit (packing must be reproducible)",
    );
  }
  return tgz;
}

/**
 * Packs a built emitter directory into `tgz`. Only what the emitter needs at
 * run time goes in (from a staging copy), not its tests and goldens.
 */
export function packEmitter(dir, tgz) {
  const stage = `${tgz}.stage`;
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  const manifest = readJson(join(dir, "package.json"));
  delete manifest.devDependencies;
  delete manifest.scripts;
  manifest.files = ["dist/src"];
  writeFileSync(join(stage, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  for (const f of ["README.md", "LICENSE"]) if (existsSync(join(dir, f))) copyFileSync(join(dir, f), join(stage, f));
  copyTree(join(dir, "dist", "src"), join(stage, "dist", "src"));
  const out = JSON.parse(run("npm", ["pack", "--json", "--pack-destination", stage], { cwd: stage, capture: true }));
  // npm 10 prints an array; npm 11+ an object keyed by package name.
  const packed = Array.isArray(out) ? out[0] : Object.values(out)[0];
  const files = packed.files.map((f) => f.path);
  if (!files.includes("dist/src/index.js")) throw new UserError(`packed emitter is missing dist/src/index.js: ${files.join(", ")}`);
  copyFileSync(join(stage, packed.filename), tgz);
  rmSync(stage, { recursive: true, force: true });
  return tgz;
}

function copyTree(from, to) {
  mkdirSync(to, { recursive: true });
  for (const e of readdirSync(from, { withFileTypes: true })) {
    if (e.isDirectory()) copyTree(join(from, e.name), join(to, e.name));
    else copyFileSync(join(from, e.name), join(to, e.name));
  }
}

/** Ensures the root node_modules has the pinned emitter; needs a prior root `npm ci`. */
export function ensureEmitter() {
  if (!existsSync(join(ROOT, "node_modules", "@typespec", "compiler")))
    throw new UserError("the root toolchain is not installed; run `npm ci` at the repository root first");
  const pin = loadEmitterPin();
  if (existsSync(MARKER) && readJson(MARKER).commit === pin.commit && installedVersion(EMITTER_NAME)) return pin;
  const tgz = buildEmitter(pin);
  // npm fails here when the emitter's peer ranges don't accept the pinned toolchain.
  run("npm", ["install", "--no-save", "--no-audit", "--no-fund", "--ignore-scripts", tgz]);
  writeFileSync(MARKER, `${JSON.stringify({ ...pin, sha256: sha256(readFileSync(tgz)) }, null, 2)}\n`);
  log(`installed ${EMITTER_NAME}@${installedVersion(EMITTER_NAME)} from ${pin.repo}@${pin.commit}`);
  return pin;
}

/**
 * Warns (never fails) when the root toolchain differs from the versions the
 * emitter's own lockfile was tested with at the pinned commit.
 */
export function warnToolchainDrift(pin = loadEmitterPin()) {
  const lock = emitterLock(pin.commit);
  if (!existsSync(lock)) {
    warn(`cannot check toolchain drift: ${lock} is missing; delete the emitter tarball in .toolchain/ to rebuild it`);
    return;
  }
  const tested = readJson(lock).packages ?? {};
  for (const name of toolchainPackages()) {
    const want = tested[`node_modules/${name}`]?.version;
    const have = installedVersion(name);
    if (want && have !== want)
      warn(`toolchain drift: ${name} is ${have} here but ${want} in the emitter's lockfile at ${pin.commit.slice(0, 12)}`);
  }
}
