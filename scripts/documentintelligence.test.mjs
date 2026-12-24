import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const descriptor = JSON.parse(readFileSync(new URL(
  "../descriptors/documentintelligence/2024-11-30.json", import.meta.url,
), "utf8"));
const { operations, types } = descriptor;

test("Document Intelligence publishes only document analysis and result operations", () => {
  assert.deepEqual(Object.keys(operations).sort(), [
    "analyze-document", "analyze-document-from-stream", "delete-analyze-result",
    "get-analyze-result", "get-analyze-result-figure", "get-analyze-result-pdf",
  ]);
  assert.deepEqual(descriptor.auth.find(({ type }) => type === "oauth2")?.scopes, [
    "https://cognitiveservices.azure.com/.default",
  ]);
  assert.deepEqual(operations["get-analyze-result"].http, {
    method: "get", path: "/documentModels/{modelId}/analyzeResults/{resultId}",
  });
  assert.deepEqual(new Set(Object.values(operations).map(({ client }) => client)), new Set([
    "document-intelligence-client",
  ]));
});

test("Document Intelligence JSON and binary analysis share the query and polling contract", () => {
  for (const key of ["analyze-document", "analyze-document-from-stream"]) {
    const op = operations[key];
    assert.equal(descriptor.clients[op.client].endpoint.template, "{endpoint}/documentintelligence");
    assert.deepEqual(op.http, { method: "post", path: "/documentModels/{modelId}:analyze" });
    assert.equal(op.params.find(({ in: location }) => location === "path").name, "model-id");
    const query = new Map(op.params.filter(({ in: location }) => location === "query")
      .map((param) => [param.name, param]));
    for (const [name, wire] of [
      ["pages", "pages"], ["locale", "locale"], ["features", "features"],
      ["output-content-format", "outputContentFormat"], ["string-index-type", "stringIndexType"],
    ]) {
      assert.equal(query.get(name)?.wire, wire);
      assert.equal(query.get(name).required, false);
    }
    assert.equal(query.get("features").style.collection, "csv");
    assert.equal(op.kind, "lro");
    assert.ok(op.responses.find(({ status }) => status.includes(202))
      ?.headers.some(({ wire }) => wire === "Operation-Location"));
    assert.equal(op.lro["final-state-via"], "operation-location");
    assert.deepEqual(op.lro["result-path"], ["analyzeResult"]);
    assert.deepEqual(op.lro["final-type"], { kind: "ref", name: "AnalyzeResult" });
  }
  assert.ok(types.AnalyzeResult.properties.some(({ wire, type }) => wire === "content" && type.kind === "string"));
});

test("Document Intelligence preserves JSON source fields and raw binary upload", () => {
  const json = operations["analyze-document"];
  assert.deepEqual(json.body, {
    mode: "param",
    param: { name: "analyze-request", required: true, type: { kind: "ref", name: "AnalyzeDocumentRequest" } },
    "content-types": ["application/json"],
  });
  assert.deepEqual(types.AnalyzeDocumentRequest.properties.map(({ name, wire, type }) => ({ name, wire, type })), [
    { name: "url-source", wire: "urlSource", type: { kind: "string", format: "url" } },
    { name: "base64-source", wire: "base64Source", type: { kind: "bytes", encoding: "base64" } },
  ]);
  const stream = operations["analyze-document-from-stream"];
  assert.equal(stream.body.mode, "param");
  assert.deepEqual(stream.body.param, {
    name: "input", required: true, type: { kind: "bytes", encoding: "binary" },
  });
  assert.ok(stream.body["content-types"].includes("application/pdf"));
  assert.ok(!stream.body["content-types"].includes("application/json"));
  const header = stream.params.find(({ in: location, name }) => location === "header" && name === "content-type");
  assert.equal(header.required, true);
  assert.ok(types[header.type.name].values.some(({ value }) => value === "application/pdf"));
});
