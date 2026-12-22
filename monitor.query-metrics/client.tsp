// cloazure customizations for monitor.query-metrics (ADR 0014).
// The spec already names the batch operation queryResources outside autorest,
// as the JS, Python and .NET MetricsClient do, so no customizations are needed.
import "../.specs/specification/monitor/data-plane/Insights/client.tsp";
import "@azure-tools/typespec-client-generator-core";
