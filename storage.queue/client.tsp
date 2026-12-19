// cloazure customizations for storage.queue (ADR 0014; cloazure ADR 0039).
import "../.specs/specification/storage/data-plane/QueueStorage/client.tsp";
import "@azure-tools/typespec-client-generator-core";

using Azure.ClientGenerator.Core;

namespace CloazureCustomizations;

// x-ms-meta-* headers are a prefix collection, as in the spec's csharp/java/cpp customizations.
#suppress "@azure-tools/typespec-client-generator-core/client-option" "Storage collection header"
@@clientOption(Storage.Queues.MetadataHeaders.metadata, "collectionHeaderPrefix", "x-ms-meta-", "clojure");

// Get Queue Service Stats returns the StorageServiceStats element shared with Blob and File.
@@TypeSpec.Xml.name(Storage.Queues.QueueServiceStats, "StorageServiceStats");
