import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const descriptor = JSON.parse(readFileSync(new URL(
  "../descriptors/keyvault.keys/2026-04-01.json", import.meta.url,
), "utf8"));
const { operations, types } = descriptor;
const param = (op, name) => operations[op].params.find((p) => p.name === name);
const fields = (type) => types[type].properties.map(({ name, wire, required, type: t }) => ({ name, wire, required, type: t }));

test("Key Vault Keys uses the vault audience and a single vault-scoped client", () => {
  assert.deepEqual(descriptor.auth.find(({ type }) => type === "oauth2")?.scopes, [
    "https://vault.azure.net/.default",
  ]);
  assert.equal(descriptor.clients["key-vault-client"].endpoint.template, "{vaultBaseUrl}");
  assert.deepEqual(new Set(Object.values(operations).map(({ client }) => client)), new Set(["key-vault-client"]));
});

test("Key Vault Keys key-version path segments stay optional like Secrets", () => {
  const versioned = Object.values(operations).filter(({ params }) => params.some(({ name }) => name === "key-version"));
  assert.ok(versioned.length >= 10);
  for (const { name, http } of versioned) {
    assert.match(http.path, /^\/keys\/\{key-name\}\/\{key-version\}/, name);
    assert.equal(param(name, "key-name").required, true, name);
    assert.equal(param(name, "key-version").required, false, name);
    assert.equal(param(name, "key-version").wire, "key-version", name);
  }
  assert.deepEqual(operations["get-key"].http, { method: "get", path: "/keys/{key-name}/{key-version}" });
});

test("Key Vault Keys list operations follow nextLink and read value items", () => {
  for (const [op, path] of [
    ["get-keys", "/keys"], ["get-key-versions", "/keys/{key-name}/versions"], ["get-deleted-keys", "/deletedkeys"],
  ]) {
    assert.equal(operations[op].kind, "paging", op);
    assert.equal(operations[op].http.path, path, op);
    assert.deepEqual(operations[op].paging["item-path"], ["value"], op);
    assert.deepEqual(operations[op].paging["next-link-path"], ["nextLink"], op);
    const { in: location, wire, required, type } = param(op, "maxresults");
    assert.deepEqual({ location, wire, required, type }, {
      location: "query", wire: "maxresults", required: false, type: { kind: "int32" },
    }, op);
  }
});

test("Key Vault Keys sign and verify carry base64url bytes with wire renames", () => {
  for (const [op, body, result] of [
    ["sign", "KeySignParameters", "KeyOperationResult"], ["verify", "KeyVerifyParameters", "KeyVerifyResult"],
  ]) {
    assert.deepEqual(operations[op].http, { method: "post", path: `/keys/{key-name}/{key-version}/${op}` });
    assert.deepEqual(operations[op].body.param, { name: "parameters", required: true, type: { kind: "ref", name: body } });
    assert.deepEqual(operations[op].responses.map(({ status, type }) => ({ status, type })), [
      { status: [200], type: { kind: "ref", name: result } },
    ]);
  }
  const alg = { kind: "ref", name: "JsonWebKeySignatureAlgorithm" };
  const b64url = { kind: "bytes", encoding: "base64url" };
  assert.deepEqual(fields("KeySignParameters"), [
    { name: "algorithm", wire: "alg", required: true, type: alg },
    { name: "value", wire: "value", required: true, type: b64url },
  ]);
  assert.deepEqual(fields("KeyVerifyParameters"), [
    { name: "algorithm", wire: "alg", required: true, type: alg },
    { name: "digest", wire: "digest", required: true, type: b64url },
    { name: "signature", wire: "value", required: true, type: b64url },
  ]);
  assert.deepEqual(fields("KeyOperationResult").find(({ name }) => name === "result"),
    { name: "result", wire: "value", required: false, type: b64url });
  assert.deepEqual(fields("KeyVerifyResult"), [{ name: "value", wire: "value", required: false, type: { kind: "boolean" } }]);
});
