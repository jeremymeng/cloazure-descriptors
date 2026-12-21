// cloazure customizations for storage.datalake (ADR 0014; cloazure ADR 0039).
import "../.specs/specification/storage/data-plane/DataLakeStorage/client.tsp";
import "@azure-tools/typespec-client-generator-core";

using Azure.ClientGenerator.Core;

namespace CloazureCustomizations;

// Ordinary list results can omit Deleted and Snapshot, as for storage.blob. Keep the upstream
// property metadata, including XML names, while relaxing only those two fields.
@doc("An Azure Storage blob.")
@TypeSpec.Xml.name("Blob")
@clientName("BlobItem", "clojure")
model BlobItemForClojure {
  ...PickProperties<Storage.DataLake.BlobItem, "name">;
  ...OptionalProperties<PickProperties<Storage.DataLake.BlobItem, "deleted" | "snapshot">>;
  ...OmitProperties<Storage.DataLake.BlobItem, "name" | "deleted" | "snapshot">;
}

@@alternateType(Storage.DataLake.BlobItem, BlobItemForClojure, "clojure");

// Operations on the account, filesystem or path URL itself have no @route, so TypeSpec gives
// them the path "/", which the client appends to that URL ("<path>/" names a different path).
// A bare "?" route gives the empty path that the spec's C#/Python ("omitSlashFromEmptyRoute")
// and JavaScript ("includeRootSlash") customizations also produce.
@@TypeSpec.Http.route(Storage.DataLake.Service.listFileSystems, "?");
@@TypeSpec.Http.route(Storage.DataLake.FileSystem.create, "?");
@@TypeSpec.Http.route(Storage.DataLake.FileSystem.setProperties, "?");
@@TypeSpec.Http.route(Storage.DataLake.FileSystem.getProperties, "?");
@@TypeSpec.Http.route(Storage.DataLake.FileSystem.delete, "?");
@@TypeSpec.Http.route(Storage.DataLake.Path.create, "?");
@@TypeSpec.Http.route(Storage.DataLake.Path.update, "?");
@@TypeSpec.Http.route(Storage.DataLake.Path.lease, "?");
@@TypeSpec.Http.route(Storage.DataLake.Path.read, "?");
@@TypeSpec.Http.route(Storage.DataLake.Path.getProperties, "?");
@@TypeSpec.Http.route(Storage.DataLake.Path.delete, "?");

// DFS list-paths returns isDirectory and contentLength as JSON strings ("true", "123"), as the
// spec's C# customization also models them.
@@alternateType(Storage.DataLake.PathItem.isDirectory, string, "clojure");
@@alternateType(Storage.DataLake.PathItem.contentLength, string, "clojure");
