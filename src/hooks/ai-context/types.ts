export interface EvaluationMetrics {
  internalRelevance: number;
  externalRelevance: number;
  assignedRoute: string;
}

export interface HybridRAGResult {
  groundedPrompt: string;
  metrics: EvaluationMetrics;
}
