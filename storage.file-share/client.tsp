// cloazure customizations for storage.file-share (ADR 0014; cloazure ADR 0039).
import "../.specs/specification/storage/data-plane/FileStorage/client.tsp";
import "@azure-tools/typespec-client-generator-core";

using Azure.ClientGenerator.Core;

namespace CloazureCustomizations;

@@alternateType(Storage.File.MetadataHeaders.metadata, Record<string>, "clojure");
#suppress "@azure-tools/typespec-client-generator-core/client-option" "Storage collection header"
@@clientOption(Storage.File.MetadataHeaders.metadata, "collectionHeaderPrefix", "x-ms-meta-", "clojure");
