// cloazure customizations for storage.file-share (ADR 0014; cloazure ADR 0039).
import "../.specs/specification/storage/data-plane/FileStorage/client.tsp";
import "@azure-tools/typespec-client-generator-core";

using Azure.ClientGenerator.Core;

namespace CloazureCustomizations;

@@alternateType(Storage.File.MetadataHeaders.metadata, Record<string>, "clojure");
#suppress "@azure-tools/typespec-client-generator-core/client-option" "Storage collection header"
@@clientOption(Storage.File.MetadataHeaders.metadata, "collectionHeaderPrefix", "x-ms-meta-", "clojure");

// FileREST only returns Prefix when the list request supplies one. Keep the upstream property
// metadata, including XML names and order, while relaxing only that field.
@doc("An enumeration of directories and files.")
@TypeSpec.Xml.name("EnumerationResults")
@clientName("ListFilesAndDirectoriesSegmentResponse", "clojure")
model ListFilesAndDirectoriesSegmentResponseForClojure {
  ...PickProperties<
    Storage.File.ListFilesAndDirectoriesSegmentResponse,
    "serviceEndpoint" | "shareName" | "shareSnapshot" | "encoded" | "directoryPath"
  >;
  ...OptionalProperties<PickProperties<Storage.File.ListFilesAndDirectoriesSegmentResponse, "prefix">>;
  ...OmitProperties<
    Storage.File.ListFilesAndDirectoriesSegmentResponse,
    "serviceEndpoint" | "shareName" | "shareSnapshot" | "encoded" | "directoryPath" | "prefix"
  >;
}

@@alternateType(
  Storage.File.ListFilesAndDirectoriesSegmentResponse,
  ListFilesAndDirectoriesSegmentResponseForClojure,
  "clojure"
);

// Directory entries reuse FileProperty upstream, but only file entries report Content-Length.
// Give directories their own copy with Content-Length optional, keeping the rest of FileProperty.
@doc("File properties.")
@TypeSpec.Xml.name("FileProperty")
@clientName("DirectoryProperty", "clojure")
model DirectoryPropertyForClojure {
  ...OptionalProperties<PickProperties<Storage.File.FileProperty, "contentLength">>;
  ...OmitProperties<Storage.File.FileProperty, "contentLength">;
}

@@alternateType(Storage.File.DirectoryItem.properties, DirectoryPropertyForClojure, "clojure");
