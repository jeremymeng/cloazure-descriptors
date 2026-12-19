import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { DESCRIPTORS, readJson } from "./lib.mjs";

const versions = ["2026-06-06", "2026-10-06", "2026-12-06", "2027-03-07"];
const byWire = (fields, wire) => fields.find((field) => field.wire === wire);
const fileCreationTime = { kind: "datetime", encoding: "rfc3339-fixed-width" };

for (const version of versions) {
  const descriptor = readJson(join(DESCRIPTORS, "storage.file-share", `${version}.json`));
  const { auth, clients, operations, types } = descriptor;

  test(`File Share ${version} preserves OAuth and explicit backup intent`, () => {
    assert.deepEqual(auth, [{ type: "oauth2", scopes: ["https://storage.azure.com/.default"] }]);
    assert.equal(byWire(clients["file-client"].params, "x-ms-version").default, version);

    for (const operation of Object.values(operations)) {
      const intent = byWire(operation.params, "x-ms-file-request-intent");
      if (operation.name === "service-get-user-delegation-key") {
        assert.equal(intent, undefined);
      } else {
        assert.equal(intent?.in, "header", operation.name);
        assert.equal(intent.required, false, operation.name);
        assert.equal(intent.default, undefined, operation.name);
        assert.equal(intent.constant, undefined, operation.name);
        assert.deepEqual(intent.type, { kind: "ref", name: "ShareTokenIntent" }, operation.name);
      }
    }
    assert.deepEqual(types.ShareTokenIntent.values.map(({ value }) => value), ["backup"]);
  });

  test(`File Share ${version} keeps mixed-entry directory listing as a single XML segment`, () => {
    const list = operations["directory-list-files-and-directories-segment"];
    assert.equal(list.kind, "basic");
    assert.equal(list.paging, null);
    assert.equal(byWire(list.params, "marker").in, "query");
    assert.equal(byWire(list.params, "comp").constant, "list");
    assert.equal(byWire(list.params, "restype").constant, "directory");
    const response = list.responses.find(({ status }) => status.includes(200));
    assert.deepEqual(response["content-types"], ["application/xml"]);

    const segment = types[response.type.name];
    assert.equal(segment.xml.name, "EnumerationResults");
    assert.equal(byWire(segment.properties, "nextMarker").xml.name, "NextMarker");
    const entries = byWire(segment.properties, "segment");
    assert.equal(entries.xml.name, "Entries");
    const { properties } = types[entries.type.name];
    assert.deepEqual(byWire(properties, "directoryItems").xml, { name: "Directory", unwrapped: true });
    assert.deepEqual(byWire(properties, "fileItems").xml, { name: "File", unwrapped: true });
    assert.deepEqual(
      byWire(properties, "symLinkItems")?.xml,
      version === "2027-03-07" ? { name: "SymLink", unwrapped: true } : undefined,
    );
  });

  test(`File Share ${version} preserves metadata prefix and fixed-width timestamps`, () => {
    for (const client of ["directory", "file", "share"]) {
      const metadata = byWire(operations[`${client}-set-metadata`].params, "x-ms-meta");
      assert.equal(metadata["header-prefix"], "x-ms-meta-");
      assert.deepEqual(metadata.type, { kind: "dict", values: { kind: "string" } });
    }
    const creationTime = byWire(operations["directory-create"].params, "x-ms-file-creation-time");
    assert.deepEqual(creationTime.type, fileCreationTime);
    for (const [wire, name] of [["start", "Start"], ["expiry", "Expiry"]]) {
      const timestamp = byWire(types.AccessPolicy.properties, wire);
      assert.deepEqual(timestamp.type, fileCreationTime);
      assert.equal(timestamp.xml.name, name);
    }
  });
}
