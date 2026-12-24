# cloazure-descriptors

Generated [cloazure](https://github.com/jeremymeng/cloazure) service descriptors,
the per-service overlays they are compiled from, and the pinned TypeSpec
toolchain that compiles them. See cloazure's
[architecture section 6.1](https://github.com/jeremymeng/cloazure/blob/main/docs/architecture.md),
[descriptor spec](https://github.com/jeremymeng/cloazure/blob/main/docs/descriptor-spec.md) and
[ADR 0014](https://github.com/jeremymeng/cloazure/blob/main/docs/adr/0014-client-customization-overlays.md).

```
manifest.edn                 ; services: id, spec repo/commit/directory, resource-provider-namespace, api-versions
<service-id>/client.tsp      ; overlay: the compile entrypoint for that service (ADR 0014)
tspconfig.yaml               ; shared, emitter-agnostic settings, passed with --config
package.json                 ; pinned TypeSpec toolchain (exact versions) ...
package-lock.json            ; ... and its lockfile; npm ci at the root installs it
toolchain/emitter.edn        ; cloazure repo + commit whose emitter/ is built and used
descriptors/<id>/<v>.json    ; generated, one per service and api-version
index.json                   ; catalog with sha256 per descriptor
scripts/                     ; generator, checks, onboarding and bump tools
.specs/  .toolchain/         ; gitignored: sparse spec checkouts and emitter builds
```

Releases are tags `<year>.<month>.<n>` (e.g. `2026.12.0`). A descriptor's
`provenance` records the spec repo, commit and directory, the compiler, TCGC
and emitter versions, and its overlay's path and git blob SHA. The descriptors
commit is never recorded: it is the tag or SHA you resolve, so descriptors whose
inputs didn't change stay byte-identical across commits.

## Using the pinned toolchain (W3.6)

Direct `.tsp` loading in cloazure (architecture section 6.3) uses this toolchain,
never the specs repo's. At a tag or SHA it needs:

- `package.json` and `package-lock.json`: run `npm ci` with them in a directory of
  its own; they pin only public npm packages.
- `toolchain/emitter.edn`: `{:repo :commit :directory :sha256}` of the emitter.
  Each GitHub release attaches the packed emitter
  (`cloazure-typespec-emitter-<commit>.tgz`); verify it against `:sha256` and
  `npm install --no-save <tarball>` into the same `node_modules` after `npm ci`.
  Packing is reproducible: building with `npm ci && npm run build` in that
  directory at that commit and packing as `scripts/emitter.mjs` does gives the
  same bytes, and the generator fails when it doesn't.
- The spec directory below that `node_modules`, so library imports walk up to it,
  and nothing installed inside the spec directory.

The emitter tarball is installed after `npm ci` rather than recorded in the
lockfile (the choice ADR 0014 decision 4 left to W3b.1), so the lockfile stays
installable anywhere and the emitter is identified by its cloazure commit.
npm fails the install when the emitter's peer ranges don't accept the pinned
libraries.

## Generating

Needs npm and git, and Node 22+ to install and use the pinned toolchain (as cloazure's `.tsp` loading does). Development and CI use Node 24.

```sh
npm ci              # the pinned toolchain
npm run generate    # rebuild descriptors/** and index.json
npm run verify      # checks only; needs no node_modules
npm test            # unit tests for the scripts; needs no node_modules
```

`npm run generate [-- --only <id>[,<id>...]]`:

1. Checks the layout: every manifest entry has an overlay `<id>/client.tsp`, every
   overlay has an entry, and each overlay imports exactly
   `../.specs/<spec-directory>/client.tsp` or `.../main.tsp`. Any mismatch fails.
2. Builds the emitter at the commit in `toolchain/emitter.edn` (a sparse checkout
   under `.toolchain/`, `npm ci`, `npm run build`, `npm pack`) once per commit and
   installs it into the root `node_modules`.
3. Makes `.specs/` a sparse (cone), blobless, depth-1 checkout of each spec commit
   with the services' directories. It fails if `.specs/node_modules` exists.
4. Runs `tsp compile <id>/client.tsp --config tspconfig.yaml --emit @cloazure/typespec-emitter`
   with `api-version=all`, the manifest's spec fields, its
   `:resource-provider-namespace` when set, and the overlay's path and git blob
   SHA as emitter options.
5. Writes the manifest's api-versions to `descriptors/<id>/`, removes everything
   else there, and rewrites `index.json`.

Warnings, never failures:

- an overlay imports `main.tsp` but the spec has a `client.tsp` at the pinned
  commit (switch the import);
- the spec declares api-versions that `manifest.edn` doesn't list;
- the root toolchain's versions differ from the emitter's own lockfile at the
  pinned commit (toolchain drift).

The overlay git blob SHA is the SHA-1 `git hash-object` id of the overlay's
committed (LF) bytes, as the descriptor contract requires 40-hex SHA-1 ids.
This repository uses git's SHA-256 object format, so `git log --find-object`
here needs the SHA-256 id; `git hash-object` in any SHA-1 repository, or
`scripts/lib.mjs` `gitBlob`, reproduces the recorded value.

## Adding a service

```sh
npm run onboard -- --id keyvault.keys --directory specification/keyvault/data-plane/Keys \
  --api-versions 7.5,7.6 --resource-provider-namespace Microsoft.KeyVault \
  [--repo Azure/azure-rest-api-specs] [--commit <sha>]
npm run generate
```

`onboard` adds the manifest entry (`--commit` defaults to the latest commit
touching the directory) and a stub overlay that imports the spec's `client.tsp`,
or `main.tsp` if it has none. Customize names and visibility in the overlay with
TCGC augment decorators scoped to `"clojure"`, e.g.
`@@clientName(KeyVault.getSecrets, "list-secrets", "clojure");`. A spec whose
relative imports leave its directory needs
`:additional-directories ["specification/..."]` under `:spec`.

### Resource provider namespace

Every descriptor has `service.resource-provider-namespace` (e.g.
`Microsoft.KeyVault`), which cloazure records as `azure.resource_provider.namespace`.
It comes from exactly one source:

- data-plane services, usually: `:resource-provider-namespace` in the manifest
  entry (`--resource-provider-namespace` for `onboard`), passed to the emitter as
  the `resource-provider-namespace` option;
- data-plane services, alternatively: the overlay `<id>/client.tsp`, e.g.

  ```tsp
  #suppress "@azure-tools/typespec-client-generator-core/client-option" "cloazure resource provider namespace"
  @@clientOption(KeyVault, "resource-provider-namespace", "Microsoft.KeyVault", "clojure");
  ```

  with no manifest key;
- ARM services: the spec's `@armProviderNamespace`, copied verbatim by the
  emitter; the manifest entry omits the key.

The emitter fails (`@cloazure/typespec-emitter/resource-provider-namespace`) when
more than one source or none is present. Values must match
`^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)+$`: at least two dot-separated
alphanumeric segments, each starting with a letter (so `microsoft.insights` is
fine, `Microsoft.Key-Vault` and `KeyVault` aren't), with no `Microsoft.`
requirement. `manifest.edn` loading checks the
pattern when the key is set; `npm run verify` checks that every descriptor has a
valid value equal to the manifest's when the manifest sets one. `bump` and
`onboard` keep the key when they rewrite the manifest.

### Document Intelligence

`documentintelligence` targets `2024-11-30` and uses the
`https://cognitiveservices.azure.com/.default` OAuth scope. Supply the resource
endpoint without `/documentintelligence`; the descriptor appends that segment.
All operations belong to `document-intelligence-client`.

- `analyze-document` takes `analyze-request` with either `url-source` or
  `base64-source` (bytes encoded as base64 in JSON).
- `analyze-document-from-stream` takes raw bytes in `input` and an explicit
  `content-type`, such as `application/pdf`.

Both operations require `model-id` and support `pages`, `locale`, `features`
(CSV), `output-content-format`, and `string-index-type`. Both poll
`Operation-Location` and return the nested `analyzeResult`. The descriptor
also exposes direct result retrieval, figure and PDF retrieval, and result
deletion, but not model administration, classification, or batch analysis.

### Key Vault Keys

`keyvault.keys` publishes only stable `2026-04-01`. It imports the spec's
`client.tsp` like `keyvault.secrets` and uses the same
`https://vault.azure.net/.default` scope and `{vaultBaseUrl}` endpoint.

- Every `/keys/{key-name}/{key-version}...` operation (`get-key`,
  `update-key`, `sign`, `verify`, `encrypt`, `wrap-key` and the rest) has an
  optional `key-version`, as in `get-secret`. The upstream `client.tsp`
  `@@override`s that make the version required for non-Rust languages don't
  apply to the `clojure` scope. Omitting it targets the latest version.
- `get-keys`, `get-key-versions` and `get-deleted-keys` page through `nextLink`
  with items under `value` and accept an optional `maxresults` (1 to 25).
- `sign` takes `parameters` with `algorithm` (wire `alg`) and `value`. `verify`
  takes `algorithm`, `digest` and `signature` (wire `value`). Their bytes are
  base64url-encoded, as is `KeyOperationResult.result` (wire `value`).
  `KeyVerifyResult.value` is a boolean. `external_mu` and `context` only appear
  in `2026-05-01-preview`.

### Key Vault Certificates

`keyvault.certificates` publishes only stable `2026-04-01`. It imports the
spec's `client.tsp` like the other Key Vault services and uses the same
`https://vault.azure.net/.default` scope and `{vaultBaseUrl}` endpoint.

- `create-certificate` (`POST /certificates/{certificate-name}/create`) takes
  `parameters` (`CertificateCreateParameters`) and returns `202` with a
  `CertificateOperation`. The spec has no LRO metadata, so it is a `basic`
  operation with no `lro`: poll `get-certificate-operation`
  (`GET /certificates/{certificate-name}/pending`) until `status` (a free-form
  string such as `inProgress` or `completed`) settles. `update-certificate-operation`
  (`PATCH .../pending`, body `certificate-operation` with required
  `cancellation-requested`, wire `cancellation_requested`) cancels it,
  `delete-certificate-operation` deletes it and `merge-certificate`
  (`POST .../pending/merge`, `201` `CertificateBundle`) merges an externally
  signed certificate.
- `get-certificate` and `update-certificate` have an optional
  `certificate-version`, as in `get-key`; omitting it targets the latest version.
- `get-certificates`, `get-certificate-versions`, `get-deleted-certificates` and
  `get-certificate-issuers` page through `nextLink` with items under `value`
  and accept an optional `maxresults`. `get-certificates` and
  `get-deleted-certificates` also accept an optional `include-pending`.

### Storage File Share

`storage.file-share` follows the pinned File Storage spec's API versions. It
uses the `https://storage.azure.com/.default` OAuth scope. For operations that
require backup intent with OAuth, callers must explicitly send
`x-ms-file-request-intent: backup`; the descriptor does not default it.

Directory listing returns a single XML segment, preserving the upstream basic
operation. Pass a nonempty `NextMarker` as the next request's `marker`.
The upstream `StringEncoded` fields (such as the list prefix and entry names)
can contain XML text alongside an `Encoded` attribute; this text-plus-attribute
shape is not faithfully represented by the current descriptor XML codec.

### Storage Blob

`storage.blob` follows the pinned Blob Storage spec's API versions and uses the
`https://storage.azure.com/.default` OAuth scope. Its overlay:

- maps `x-ms-meta-*` and the object replication `x-ms-or-*` response headers to
  prefix collections. The `x-ms-or-` collection also contains
  `x-ms-or-policy-id`, which is also decoded on its own;
- drops `submitBatch` (service and container, `multipart/mixed`) and
  `BlockBlob.query` (quick query) with the emitter's
  `@@clientOption(op, "exclude", true, "clojure")`. `@@scope(op, "!clojure")`
  doesn't work: the spec already negation-scopes each of them, and TCGC keeps
  only the last negation `@@scope`, which is the spec's;
- gives operations on the blob URL itself (download, get properties, delete,
  creates, uploads and copies) an empty path. Without it they get `/`, and
  `<blob>/` names a different blob.

Hierarchical listing pages hold both `Blob` and `BlobPrefix` entries, but the
paged items are only the blobs; read prefixes from the pages.

### Storage DataLake

`storage.datalake` follows the pinned Data Lake Storage spec's API versions and
uses the `https://storage.azure.com/.default` OAuth scope. Its overlay:

- gives operations on the account, filesystem or path URL itself (filesystem
  create, properties and delete, and path create, update, lease, read,
  properties and delete) an empty path, as for `storage.blob`;
- makes `BlobItem`'s `Deleted` and `Snapshot` optional, as for `storage.blob`.

`list-paths` and `list-file-systems` return JSON and continue through the
`x-ms-continuation` response header into the next request's `continuation`.
`list-blob-hierarchy-segment` returns XML and continues through `NextMarker`;
its paged items are only the blobs, so read prefixes from the pages.
`path-update` requires a body, as upstream declares; send empty bytes for
actions without data, or use the dedicated `path-flush-data`,
`path-set-access-control` and `path-set-access-control-recursive` operations.

### Monitor Metrics Query

`monitor.query-metrics` follows the pinned Insights data-plane spec (`2024-02-01`)
and uses the `https://metrics.monitor.azure.com/.default` OAuth scope. Its only
operation, `query-resources`, posts a batch of resource IDs to
`/subscriptions/{subscriptionId}/metrics:getBatch`. The endpoint is regional
(`https://<region>.metrics.monitor.azure.com`) and has no default: the region
must match the queried resources. `metric-names` is a CSV query array; the
times are plain strings and `interval` an ISO 8601 duration string or `FULL`.

### Monitor Logs Query

`monitor.query-logs` follows the pinned OperationalInsights data-plane spec and
uses the `https://api.loganalytics.io/.default` OAuth scope. The spec versions
the API as `v1` in the server URL (`{endpoint}/{apiVersion}`), so `api-version`
is an endpoint parameter defaulting to `v1`, and `endpoint` defaults to
`https://api.loganalytics.io`. Its overlay renames the client's operations to
the Go and .NET names: `query-workspace`, `query-resource` (the resource ID is
an `allow-reserved` path parameter) and `query-batch`. Query results are tables
of columns and rows; partial failures return 200 with an `error` property.
## `index.json`

```json
{
  "index-version": 1,
  "services": {
    "keyvault.secrets": {
      "api-versions": {
        "7.5": { "path": "descriptors/keyvault.secrets/7.5.json", "sha256": "<hex of the file bytes>" }
      }
    }
  }
}
```

Keys are sorted, so the index changes only when a descriptor does.

## Workflows

- **generate** (PRs touching the manifest, overlays, toolchain, scripts or
  output; pushes to `main`): checks the emitter pin, runs `npm test` and
  `npm run verify`, then performs a full regeneration that must
  leave the checkout unchanged. A PR that changes inputs must commit the
  regenerated output. When regeneration changes files, the run uploads
  `descriptors/` and `index.json` as the `regenerated-descriptors` artifact, so
  contributors who can't build the emitter locally (e.g. behind an npm feed
  missing a pinned package) can `gh run download <run-id> -n regenerated-descriptors`
  and commit the result. The job still fails on the diff, and on a failed verify.
- **bump** (weekly and on demand): moves each service to the latest spec commit
  touching its directory, runs `npm run generate -- --add-versions`, and opens or
  updates a PR from `bump/specs`. It warns when cloazure's `emitter/` has moved
  past `toolchain/emitter.edn`; emitter bumps are manual PRs.
- **release** (run on `main`, or push a tag): checks the emitter pin and
  regenerates to prove the commit is reproducible, then creates the tag
  (by default the next `<year>.<month>.<n>`)
  and a GitHub release with `index.json` and the packed emitter.

To bump the emitter, land the emitter change in `jeremymeng/cloazure`'s
`main` first. Update `:commit` in `toolchain/emitter.edn` to a commit reachable
from that branch, update `:sha256` to match the new packed emitter, and commit
the regenerated output in the bump PR. Do not pin a feature-branch-only commit:
cloazure `main` must be able to load what the pinned emitter produces. The
**generate**, **bump**, and **release** workflows fail if GitHub cannot confirm
reachability. Run `node scripts/verify-emitter-pin.mjs` to check the pin locally.

Repository settings these need:

- Settings → Actions → General → Workflow permissions: allow GitHub Actions to
  create and approve pull requests (for **bump**).
- Optional `BUMP_TOKEN` secret (fine-grained token with contents and
  pull-requests write on this repository): PRs opened with the default token
  don't trigger **generate**, so without it bump PRs get no check run.
