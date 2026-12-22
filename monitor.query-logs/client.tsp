// cloazure customizations for monitor.query-logs (ADR 0014).
import "../.specs/specification/monitor/data-plane/OperationalInsights/client.tsp";
import "@azure-tools/typespec-client-generator-core";

using Azure.ClientGenerator.Core;

namespace CloazureCustomizations;

// The spec's MonitorQueryLogsClient names its methods after the wire operations
// (execute, executeWithResourceId, batch); use the Go and .NET client's names,
// which the JS LogsQueryClient's queryWorkspace/queryResource/queryBatch match.
@@clientName(ClientCustomizations.MonitorQueryLogsClient.execute, "queryWorkspace", "clojure");
@@clientName(ClientCustomizations.MonitorQueryLogsClient.executeWithResourceId, "queryResource", "clojure");
@@clientName(ClientCustomizations.MonitorQueryLogsClient.batch, "queryBatch", "clojure");
