// cloazure customizations for documentintelligence (ADR 0014).
import "../.specs/specification/ai/data-plane/DocumentIntelligence/client.tsp";
import "@azure-tools/typespec-client-generator-core";

using Azure.ClientGenerator.Core;
using DocumentIntelligence;

namespace CloazureCustomizations;

// The upstream client omits the binary variant and the direct polling operation.
@client({ name: "DocumentAnalysisProtocolClient", service: DocumentIntelligence }, "clojure")
interface DocumentAnalysisProtocolClient {
  analyzeDocumentFromStream is DocumentModels.analyzeDocumentFromStream;
  getAnalyzeResult is DocumentModels.getAnalyzeResult;
}

@@clientLocation(DocumentAnalysisProtocolClient.analyzeDocumentFromStream, ClientCustomizations.DocumentIntelligenceClient, "clojure");
@@clientLocation(DocumentAnalysisProtocolClient.getAnalyzeResult, ClientCustomizations.DocumentIntelligenceClient, "clojure");

@@scope(ClientCustomizations.DocumentIntelligenceClient.analyzeBatchDocuments, "!clojure");
@@scope(ClientCustomizations.DocumentIntelligenceClient.listAnalyzeBatchResults, "!clojure");
@@scope(ClientCustomizations.DocumentIntelligenceClient.deleteAnalyzeBatchResult, "!clojure");
@@scope(ClientCustomizations.DocumentIntelligenceClient.getAnalyzeBatchResult, "!clojure");
@@scope(ClientCustomizations.DocumentIntelligenceClient.classifyDocument, "!clojure");

alias Administration = ClientCustomizations.DocumentIntelligenceAdministrationClient;
@@scope(Administration.buildDocumentModel, "!clojure");
@@scope(Administration.composeModel, "!clojure");
@@scope(Administration.authorizeModelCopy, "!clojure");
@@scope(Administration.copyModelTo, "!clojure");
@@scope(Administration.getModel, "!clojure");
@@scope(Administration.listModels, "!clojure");
@@scope(Administration.deleteModel, "!clojure");
@@scope(Administration.getResourceDetails, "!clojure");
@@scope(Administration.getOperation, "!clojure");
@@scope(Administration.listOperations, "!clojure");
@@scope(Administration.buildClassifier, "!clojure");
@@scope(Administration.authorizeClassifierCopy, "!clojure");
@@scope(Administration.copyClassifierTo, "!clojure");
@@scope(Administration.getClassifier, "!clojure");
@@scope(Administration.listClassifiers, "!clojure");
@@scope(Administration.deleteClassifier, "!clojure");
