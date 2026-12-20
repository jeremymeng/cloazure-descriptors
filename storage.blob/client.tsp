// cloazure customizations for storage.blob (ADR 0014; cloazure ADR 0039).
import "../.specs/specification/storage/data-plane/BlobStorage/client.tsp";
import "@azure-tools/typespec-client-generator-core";

using Azure.ClientGenerator.Core;

namespace CloazureCustomizations;

// Ordinary list results can omit Deleted and Snapshot. Keep the upstream property
// metadata, including XML names, while relaxing only those two fields.
@doc("Represents a blob.")
@TypeSpec.Xml.name("Blob")
@clientName("BlobItem", "clojure")
model BlobItemForClojure {
  ...PickProperties<Storage.Blob.BlobItem, "name">;
  ...OptionalProperties<PickProperties<Storage.Blob.BlobItem, "deleted" | "snapshot">>;
  ...OmitProperties<Storage.Blob.BlobItem, "name" | "deleted" | "snapshot">;
}

@@alternateType(Storage.Blob.BlobItem, BlobItemForClojure, "clojure");

// x-ms-meta-* headers are a prefix collection, as in the spec's csharp/javascript/cpp customizations.
@@alternateType(Storage.Blob.MetadataHeaders.metadata, Record<string>, "clojure");
#suppress "@azure-tools/typespec-client-generator-core/client-option" "Storage collection header"
@@clientOption(Storage.Blob.MetadataHeaders.metadata, "collectionHeaderPrefix", "x-ms-meta-", "clojure");

// Object replication status arrives as x-ms-or-<policy-id>_<rule-id> headers. The prefix also
// matches x-ms-or-policy-id, which stays a separate header as well.
@@alternateType(Storage.Blob.ObjectReplicationHeaders.objectReplicationRules, Record<string>, "clojure");
#suppress "@azure-tools/typespec-client-generator-core/client-option" "Storage collection header"
@@clientOption(Storage.Blob.ObjectReplicationHeaders.objectReplicationRules, "collectionHeaderPrefix", "x-ms-or-", "clojure");

// Blob batch (multipart/mixed) and quick query are out of scope for the descriptors.
// @@scope(..., "!clojure") can't exclude them: the spec's own negation @@scope on each
// (e.g. "!rust,!cpp") is applied after this overlay and TCGC keeps only the last one.
#suppress "@azure-tools/typespec-client-generator-core/client-option" "Out of descriptor scope"
@@clientOption(Storage.Blob.Service.submitBatch, "exclude", true, "clojure");
#suppress "@azure-tools/typespec-client-generator-core/client-option" "Out of descriptor scope"
@@clientOption(Storage.Blob.Container.submitBatch, "exclude", true, "clojure");
#suppress "@azure-tools/typespec-client-generator-core/client-option" "Out of descriptor scope"
@@clientOption(Storage.Blob.BlockBlob.query, "exclude", true, "clojure");
// Operations on the blob URL itself have no @route, so TypeSpec gives them the path "/", which
// the client appends to the blob URL ("<blob>/" names a different blob). A bare "?" route
// gives the empty path that the spec's C#/Python/JavaScript customizations also produce.
@@TypeSpec.Http.route(Storage.Blob.Blob.download, "?");
@@TypeSpec.Http.route(Storage.Blob.Blob.getProperties, "?");
@@TypeSpec.Http.route(Storage.Blob.Blob.delete, "?");
@@TypeSpec.Http.route(Storage.Blob.Blob.startCopyFromUrl, "?");
@@TypeSpec.Http.route(Storage.Blob.Blob.copyFromUrl, "?");
@@TypeSpec.Http.route(Storage.Blob.PageBlob.create, "?");
@@TypeSpec.Http.route(Storage.Blob.AppendBlob.create, "?");
@@TypeSpec.Http.route(Storage.Blob.BlockBlob.upload, "?");
@@TypeSpec.Http.route(Storage.Blob.BlockBlob.uploadBlobFromUrl, "?");