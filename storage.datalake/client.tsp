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

// DFS list-paths returns isDirectory and contentLength as JSON strings ("true", "123"), as the
// spec's C# customization also models them.
@@alternateType(Storage.DataLake.PathItem.isDirectory, string, "clojure");
@@alternateType(Storage.DataLake.PathItem.contentLength, string, "clojure");
