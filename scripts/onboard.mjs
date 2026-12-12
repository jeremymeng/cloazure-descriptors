// `npm run onboard -- --id <service-id> --directory <spec-directory> --api-versions <v>[,<v>...]
//                    [--resource-provider-namespace <Namespace.Name>]
//                    [--repo Azure/azure-rest-api-specs] [--commit <sha>]`
//
// Adds a manifest.edn entry and the stub overlay <id>/client.tsp (ADR 0014
// decision 2). The stub imports the spec's client.tsp when the spec directory
// has one at the commit, and main.tsp otherwise. --commit defaults to the
// latest commit touching the directory. Data-plane services take the namespace
// from --resource-provider-namespace or from an overlay @@clientOption; ARM
// services omit it (the emitter derives it from @armProviderNamespace and fails
// on more than one source or none). Run `npm run generate` afterwards.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { latestCommit } from "./github.mjs";
import { checkoutSpecs, loadManifest, log, overlayPath, ROOT, SPECS, UserError, writeManifest } from "./lib.mjs";
import { main } from "./main.mjs";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith("--") || argv[i + 1] === undefined) throw new UserError(`bad argument ${argv[i]}`);
    args[argv[i].slice(2)] = argv[i + 1];
  }
  return args;
}

main(async () => {
  const args = parseArgs(process.argv.slice(2));
  for (const k of ["id", "directory", "api-versions"]) if (!args[k]) throw new UserError(`--${k} is required`);
  const repo = args.repo ?? "Azure/azure-rest-api-specs";
  const manifest = loadManifest();
  if (manifest.services.some((s) => s.id === args.id)) throw new UserError(`${args.id} is already in manifest.edn`);
  const overlay = join(ROOT, overlayPath(args.id));
  if (existsSync(overlay)) throw new UserError(`${overlayPath(args.id)} already exists`);
  const commit = args.commit ?? (await latestCommit(repo, args.directory)).sha;
  const entry = {
    id: args.id,
    repo,
    commit,
    directory: args.directory.replace(/\/+$/, ""),
    additionalDirectories: [],
    apiVersions: args["api-versions"].split(","),
    resourceProviderNamespace: args["resource-provider-namespace"],
  };
  manifest.services.push(entry);
  // Validates the new entry before touching any file.
  writeManifest(manifest);
  try {
    loadManifest();
  } catch (e) {
    manifest.services.pop();
    writeManifest(manifest);
    throw e;
  }
  checkoutSpecs(repo, commit, [entry.directory]);
  const file = existsSync(join(SPECS, entry.directory, "client.tsp")) ? "client.tsp" : "main.tsp";
  if (!existsSync(join(SPECS, entry.directory, file))) throw new UserError(`${entry.directory} has neither client.tsp nor main.tsp at ${commit}`);
  mkdirSync(join(ROOT, args.id), { recursive: true });
  writeFileSync(
    overlay,
    `// cloazure customizations for ${args.id} (ADR 0014): add "clojure"-scoped TCGC decorators below.
import "../.specs/${entry.directory}/${file}";
import "@azure-tools/typespec-client-generator-core";
`,
  );
  log(`added ${args.id} at ${repo}@${commit} and ${overlayPath(args.id)} importing ${file}; run \`npm run generate\``);
});
