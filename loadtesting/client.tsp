// cloazure customizations for loadtesting (ADR 0014).
import "../.specs/specification/loadtestservice/data-plane/loadtesting/client.tsp";
import "@azure-tools/typespec-client-generator-core";

using Azure.ClientGenerator.Core;

namespace CloazureCustomizations;

// The spec splits these across LoadTestAdministrationClient and LoadTestRunClient, which
// share operation names; cloazure exposes one service, so prefix the test-run variants.
@@clientName(Customizations.TestRunOperations.createOrUpdateAppComponents, "createOrUpdateTestRunAppComponents", "clojure");
@@clientName(Customizations.TestRunOperations.createOrUpdateServerMetricsConfig, "createOrUpdateTestRunServerMetricsConfig", "clojure");
@@clientName(Customizations.TestRunOperations.getAppComponents, "getTestRunAppComponents", "clojure");
@@clientName(Customizations.TestRunOperations.getServerMetricsConfig, "getTestRunServerMetricsConfig", "clojure");

// Same rename the other SDKs apply; a bare "stop" is ambiguous in a single service namespace.
@@clientName(Customizations.TestRunOperations.stop, "stopTestRun", "clojure");
