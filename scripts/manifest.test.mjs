import assert from "node:assert/strict";
import { test } from "node:test";
import { namespaceErrors } from "./index.mjs";
import { formatManifest, parseManifest, UserError } from "./lib.mjs";

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);

const manifestText = (ns) => `{:services [{:id "kv"
             :source :typespec
             :spec {:repo "Azure/azure-rest-api-specs" :commit "${SHA_A}" :directory "specification/kv"}
             ${ns === undefined ? "" : `:resource-provider-namespace ${JSON.stringify(ns)}`}
             :api-versions ["7.6"]}]}`;

test("accepts dotted resource provider namespaces, including lowercase segments", () => {
  for (const ns of ["Microsoft.KeyVault", "Microsoft.AppConfiguration", "Dynatrace.Observability", "A.B.C1", "microsoft.insights", "microsoft.keyVault"])
    assert.equal(parseManifest(manifestText(ns)).services[0].resourceProviderNamespace, ns);
});

test("the namespace is optional", () => {
  assert.equal("resourceProviderNamespace" in parseManifest(manifestText()).services[0], false);
});

test("rejects malformed resource provider namespaces", () => {
  for (const ns of ["", " Microsoft.KeyVault", "Microsoft.KeyVault ", "KeyVault", "insights", "1Microsoft.KeyVault", "Microsoft.1KeyVault", "Microsoft..KeyVault", "Microsoft.Key-Vault", "Microsoft.KeyVault."])
    assert.throws(() => parseManifest(manifestText(ns)), UserError, JSON.stringify(ns));
  assert.throws(
    () => parseManifest(manifestText("x").replace('"x"', "42")),
    UserError,
  );
});

test("bump keeps the namespace when it rewrites the manifest", () => {
  const m = parseManifest(manifestText("Microsoft.KeyVault"));
  m.services[0].commit = SHA_B;
  const s = parseManifest(formatManifest(m)).services[0];
  assert.equal(s.commit, SHA_B);
  assert.equal(s.resourceProviderNamespace, "Microsoft.KeyVault");
});

test("onboard writes the namespace with a new entry, and omits it for ARM", () => {
  const m = parseManifest(manifestText("Microsoft.KeyVault"));
  const entry = { id: "appconfig", repo: "Azure/azure-rest-api-specs", commit: SHA_B, directory: "specification/ac", additionalDirectories: [], apiVersions: ["2024-09-01"] };
  m.services.push({ ...entry, resourceProviderNamespace: "Microsoft.AppConfiguration" });
  m.services.push({ ...entry, id: "arm.x", resourceProviderNamespace: undefined });
  const text = formatManifest(m);
  const byId = Object.fromEntries(parseManifest(text).services.map((s) => [s.id, s]));
  assert.equal(byId.appconfig.resourceProviderNamespace, "Microsoft.AppConfiguration");
  assert.equal(byId.kv.resourceProviderNamespace, "Microsoft.KeyVault");
  assert.equal("resourceProviderNamespace" in byId["arm.x"], false);
  assert.equal(text.match(/:resource-provider-namespace "/g).length, 2);
});

test("verify requires the descriptor namespace to match the manifest", () => {
  const dataPlane = { resourceProviderNamespace: "Microsoft.KeyVault" };
  const d = (ns) => ({ service: { id: "kv", "api-version": "7.6", "resource-provider-namespace": ns } });
  assert.deepEqual(namespaceErrors(dataPlane, "p", d("Microsoft.KeyVault")), []);
  assert.match(namespaceErrors(dataPlane, "p", d("Microsoft.AppConfiguration"))[0], /manifest says Microsoft.KeyVault/);
  assert.match(namespaceErrors(dataPlane, "p", { service: {} })[0], /has no service.resource-provider-namespace/);
  assert.match(namespaceErrors(dataPlane, "p", {})[0], /has no service.resource-provider-namespace/);
});

test("verify requires a valid namespace from the overlay or ARM spec when the manifest has none", () => {
  const arm = {};
  const d = (ns) => ({ service: { "resource-provider-namespace": ns } });
  assert.deepEqual(namespaceErrors(arm, "p", d("Microsoft.Resources")), []);
  assert.deepEqual(namespaceErrors(arm, "p", d("microsoft.insights")), []);
  assert.match(namespaceErrors(arm, "p", { service: {} })[0], /has no/);
  assert.match(namespaceErrors(arm, "p", d("Microsoft.Key-Vault"))[0], /invalid/);
  assert.match(namespaceErrors(arm, "p", d(""))[0], /invalid/);
});
