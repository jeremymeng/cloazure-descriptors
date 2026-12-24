import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const descriptor = JSON.parse(readFileSync(new URL(
  "../descriptors/keyvault.certificates/2026-04-01.json", import.meta.url,
), "utf8"));
const { operations, types } = descriptor;
const param = (op, name) => operations[op].params.find((p) => p.name === name);
const field = (type, name) => {
  const { wire, required, type: t } = types[type].properties.find((p) => p.name === name);
  return { wire, required, type: t };
};
const responses = (op) => operations[op].responses.map(({ status, type }) => ({ status, type }));
const ref = (name) => ({ kind: "ref", name });

test("Key Vault Certificates uses the vault audience and a single vault-scoped client", () => {
  assert.deepEqual(descriptor.auth.find(({ type }) => type === "oauth2")?.scopes, [
    "https://vault.azure.net/.default",
  ]);
  assert.equal(descriptor.clients["key-vault-client"].endpoint.template, "{vaultBaseUrl}");
  assert.deepEqual(new Set(Object.values(operations).map(({ client }) => client)), new Set(["key-vault-client"]));
});

test("Key Vault Certificates create and pending operations are plain calls, not LROs", () => {
  for (const op of ["create-certificate", "get-certificate-operation", "update-certificate-operation",
    "delete-certificate-operation", "merge-certificate"]) {
    assert.equal(operations[op].kind, "basic", op);
    assert.equal(operations[op].lro, null, op);
  }
  assert.deepEqual(operations["create-certificate"].http, { method: "post", path: "/certificates/{certificate-name}/create" });
  assert.deepEqual(operations["create-certificate"].body.param, {
    name: "parameters", required: true, type: ref("CertificateCreateParameters"),
  });
  assert.deepEqual(responses("create-certificate"), [{ status: [202], type: ref("CertificateOperation") }]);
  for (const [op, method, status] of [
    ["get-certificate-operation", "get", 200], ["update-certificate-operation", "patch", 200],
    ["delete-certificate-operation", "delete", 200],
  ]) {
    assert.deepEqual(operations[op].http, { method, path: "/certificates/{certificate-name}/pending" }, op);
    assert.deepEqual(responses(op), [{ status: [status], type: ref("CertificateOperation") }], op);
  }
  assert.deepEqual(operations["update-certificate-operation"].body.param, {
    name: "certificate-operation", required: true, type: ref("CertificateOperationUpdateParameter"),
  });
  assert.deepEqual(field("CertificateOperationUpdateParameter", "cancellation-requested"),
    { wire: "cancellation_requested", required: true, type: { kind: "boolean" } });
  assert.deepEqual(operations["merge-certificate"].http, { method: "post", path: "/certificates/{certificate-name}/pending/merge" });
  assert.deepEqual(responses("merge-certificate"), [{ status: [201], type: ref("CertificateBundle") }]);
  assert.deepEqual(field("CertificateOperation", "status"), { wire: "status", required: false, type: { kind: "string" } });
  assert.deepEqual(field("CertificateOperation", "csr"),
    { wire: "csr", required: false, type: { kind: "bytes", encoding: "base64" } });
});

test("Key Vault Certificates certificate-version path segments stay optional like Keys", () => {
  for (const op of ["get-certificate", "update-certificate"]) {
    assert.equal(operations[op].http.path, "/certificates/{certificate-name}/{certificate-version}", op);
    assert.equal(param(op, "certificate-name").required, true, op);
    assert.equal(param(op, "certificate-version").required, false, op);
  }
});

test("Key Vault Certificates list operations follow nextLink and read value items", () => {
  for (const [op, path, pending] of [
    ["get-certificates", "/certificates", true], ["get-certificate-versions", "/certificates/{certificate-name}/versions", false],
    ["get-deleted-certificates", "/deletedcertificates", true], ["get-certificate-issuers", "/certificates/issuers", false],
  ]) {
    assert.equal(operations[op].kind, "paging", op);
    assert.equal(operations[op].http.path, path, op);
    assert.deepEqual(operations[op].paging["item-path"], ["value"], op);
    assert.deepEqual(operations[op].paging["next-link-path"], ["nextLink"], op);
    assert.equal(param(op, "maxresults").required, false, op);
    assert.equal(param(op, "include-pending")?.in, pending ? "query" : undefined, op);
  }
});
