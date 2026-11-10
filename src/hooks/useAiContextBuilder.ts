"use client";

import { useState } from "react";
import { EvaluationMetrics, HybridRAGResult } from "./ai-context/types";
import { fetchExternalContext } from "./ai-context/fetchExternalContext";

export type { EvaluationMetrics, HybridRAGResult };

export function useAiContextBuilder() {
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  const buildContextualPrompt = async (userQuery: string): Promise<HybridRAGResult> => {
    setIsProcessing(true);
    const queryContainsExternal = /기상|날씨|태풍|환율|시장동향|외부요인/i.test(userQuery);
    const externalContext = queryContainsExternal ? await fetchExternalContext(userQuery) : "";

    const metrics: EvaluationMetrics = {
      internalRelevance: 0.0,
      externalRelevance: queryContainsExternal ? 0.88 : 0.0,
      assignedRoute: queryContainsExternal ? "EXTERNAL_ONLY" : "V2_EXECUTE_ROUTE",
    };

    const groundedPrompt = externalContext
      ? `\n<EXTERNAL_CONTEXT>\n${externalContext}\n</EXTERNAL_CONTEXT>\n`
      : "";

    setIsProcessing(false);
    return { groundedPrompt, metrics };
  };

  const buildAiContext = async (userQuery: string): Promise<string> => {
    const result = await buildContextualPrompt(userQuery);
    return result.groundedPrompt;
  };

  return {
    buildContextualPrompt,
    buildAiContext,
    isProcessing,
  };
}
