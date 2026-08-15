"use client";

import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissionGuard } from "./useAiSearchDownloads";
import { EvaluationMetrics, HybridRAGResult } from "./ai-context/types";
import { fetchInternalErpContext } from "./ai-context/fetchInternalErpContext";
import { fetchExternalContext } from "./ai-context/fetchExternalContext";

export type { EvaluationMetrics, HybridRAGResult };

export function useAiContextBuilder() {
  const { appUser } = useAuth();
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const { hasPermission } = usePermissionGuard(appUser);

  const buildContextualPrompt = async (userQuery: string): Promise<HybridRAGResult> => {
    setIsProcessing(true);
    const queryContainsInternal = /출하|배송|재고|결재|승인|지출|돈|금액|개수|잔액|전표|회계|회의|미팅|일정|공지|매출|생산|인사|급여|월급|연차|휴가|설정|요금|플랜|관리자/i.test(userQuery);
    const queryContainsExternal = /기상|날씨|태풍|환율|시장동향|외부요인/i.test(userQuery);

    let internalContext = "";
    let externalContext = "";

    const [internalRes, externalRes] = await Promise.all([
      queryContainsInternal ? fetchInternalErpContext(userQuery, appUser, hasPermission) : Promise.resolve(""),
      queryContainsExternal ? fetchExternalContext(userQuery) : Promise.resolve("")
    ]);

    internalContext = internalRes;
    externalContext = externalRes;

    const metrics: EvaluationMetrics = {
      internalRelevance: queryContainsInternal ? 0.95 : 0.0,
      externalRelevance: queryContainsExternal ? 0.88 : 0.0,
      assignedRoute:
        queryContainsInternal && queryContainsExternal
          ? "HYBRID_DUAL_ROUTE"
          : queryContainsInternal
          ? "INTERNAL_ONLY"
          : "EXTERNAL_ONLY",
    };

    const combinedContext = (internalContext + "\n" + externalContext).trim().substring(0, 4500);

    const groundedPrompt = `
<ERP_CONTEXT>
${combinedContext || "조회된 ERP 데이터가 없습니다."}
</ERP_CONTEXT>

<USER_QUESTION>
${userQuery}
</USER_QUESTION>

<INSTRUCTION>
위 <ERP_CONTEXT>에 제시된 정보만을 바탕으로 <USER_QUESTION>에 대해 정확하게 답변하세요.
수량, 결재 문서, 수신함 내역이 있는 경우 리스트 형태로 명확하게 정리해 주세요.
데이터에 없는 내용에 대해 절대 거짓으로 답변을 지어내지 말라.
</INSTRUCTION>
`.trim();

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
