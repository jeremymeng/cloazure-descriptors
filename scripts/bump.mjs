// `npm run bump`: the scheduled bump check (architecture section 6.1).
// Moves each service's spec commit to the latest commit on the spec repo's
// default branch that touches its spec directory, and reports whether the
// cloazure emitter has moved past toolchain/emitter.edn. The workflow then runs
// `npm run generate -- --add-versions`, which also adds newly declared
// api-versions and warns about entrypoint drift, and opens a PR with the result.
import { appendFileSync } from "node:fs";
import { isAhead, latestCommit } from "./github.mjs";
import { loadEmitterPin, loadManifest, log, warn, writeManifest } from "./lib.mjs";
import { main } from "./main.mjs";

main(async () => {
  const manifest = loadManifest();
  const lines = [];
  for (const s of manifest.services) {
    const dirs = [s.directory, ...s.additionalDirectories];
    const latest = await Promise.all(dirs.map((d) => latestCommit(s.repo, d)));
    const next = latest.sort((a, b) => b.date.localeCompare(a.date))[0].sha;
    if (await isAhead(s.repo, s.commit, next)) {
      lines.push(`- \`${s.id}\`: ${s.repo}@${s.commit.slice(0, 12)} → [${next.slice(0, 12)}](https://github.com/${s.repo}/commit/${next})`);
      s.commit = next;
    }
  }
  if (lines.length) writeManifest(manifest);
  const pin = loadEmitterPin();
  const emitterHead = (await latestCommit(pin.repo, pin.directory)).sha;
  if (await isAhead(pin.repo, pin.commit, emitterHead))
    warn(`${pin.repo}/${pin.directory} has newer commits (${emitterHead.slice(0, 12)}) than toolchain/emitter.edn (${pin.commit.slice(0, 12)})`);
  const summary = lines.length ? `Spec commits bumped:\n\n${lines.join("\n")}\n` : "No spec commits to bump.\n";
  log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  if (process.env.BUMP_SUMMARY) appendFileSync(process.env.BUMP_SUMMARY, summary);
});
