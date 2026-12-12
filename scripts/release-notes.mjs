// `node scripts/release-notes.mjs <tag> <emitter-tarball>`: Markdown notes for a release.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { loadEmitterPin, loadManifest, readJson, ROOT, sha256 } from "./lib.mjs";
import { main } from "./main.mjs";

main(() => {
  const [tag, tarball] = process.argv.slice(2);
  const pin = loadEmitterPin();
  const pkg = readJson(`${ROOT}/package.json`);
  const lines = [
    `Descriptors at \`${tag}\`. Resolve them with \`{:ref "${tag}"}\` (architecture section 6.2); hashes are in \`index.json\`.`,
    "",
    "| Service | Spec | api-versions |",
    "|---|---|---|",
    ...loadManifest().services.map(
      (s) =>
        `| \`${s.id}\` | [${s.repo}@${s.commit.slice(0, 12)}](https://github.com/${s.repo}/tree/${s.commit}/${s.directory}) | ${s.apiVersions.join(", ")} |`,
    ),
    "",
    "Toolchain:",
    "",
    `- Emitter: [${pin.repo}@${pin.commit.slice(0, 12)}](https://github.com/${pin.repo}/tree/${pin.commit}/${pin.directory}) (\`toolchain/emitter.edn\`)`,
    ...Object.entries(pkg.dependencies).map(([n, v]) => `- \`${n}\` ${v}`),
  ];
  if (tarball) lines.push("", `Attached \`${basename(tarball)}\` is that emitter, packed; sha256 \`${sha256(readFileSync(tarball))}\`.`);
  console.log(lines.join("\n"));
});
