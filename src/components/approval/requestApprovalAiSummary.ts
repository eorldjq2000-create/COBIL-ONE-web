import { apiFetch } from "@/lib/apiClient";
import { isIntegrationEnabled, isLocalInstallMode } from "@/lib/local/localMode";

export interface RequestAiSummaryOptions {
  content?: string;
  docTitle?: string;
  apiFetchFn?: typeof apiFetch;
  t?: (key: string) => string;
  localAiReady?: boolean;
}

export interface RequestAiSummaryResult {
  success: boolean;
  summary?: string;
  errorMessage?: string;
}

export async function requestApprovalAiSummary({
  content = "",
  docTitle = "",
  apiFetchFn = apiFetch,
  t = (k: string) => k,
  localAiReady = false,
}: RequestAiSummaryOptions): Promise<RequestAiSummaryResult> {
  if (isLocalInstallMode()) {
    if (!localAiReady && !isIntegrationEnabled("ai_assistant")) {
      return { success: false, errorMessage: t("local.integrations.firstLaunchLocked") };
    }
    try {
      const textToSummarize = content || docTitle || "";
      const res = await apiFetchFn("/api/v2/local-ai", {
        method: "POST",
        body: JSON.stringify({
          action: "chat",
          systemPrompt: "다음 결재 문서를 3줄 이내로 핵심만 요약하세요.",
          prompt: `제목: ${docTitle}\n내용: ${textToSummarize}`,
          maxTokens: 256,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, errorMessage: data?.error?.message || "로컬 AI가 꺼져 있습니다. 설정 > 로컬 AI에서 켜 주세요." };
      }
      return data?.reply ? { success: true, summary: data.reply } : { success: false, errorMessage: "요약을 만들지 못했습니다" };
    } catch {
      return { success: false, errorMessage: "로컬 AI 요약 요청에 실패했습니다" };
    }
  }
  try {
    const textToSummarize = content || docTitle || "";
    const res = await apiFetchFn("/api/summarize", {
      method: "POST",
      body: JSON.stringify({
        contents: [
          { text: "다음 결재 문서를 3줄로 요약해줘: 제목/금액/핵심 요청" },
          { text: textToSummarize }
        ]
      }),
    });

    if (res.status === 429) {
      return { success: false, errorMessage: t('app.aiLimitExceeded') || "오늘 AI 사용 한도를 초과했습니다" };
    }
    if (!res.ok) {
      return { success: false, errorMessage: t('app.aiSummaryFailed') || "요약을 만들지 못했습니다" };
    }
    const data = await res.json();
    return data?.summary
      ? { success: true, summary: data.summary }
      : { success: false, errorMessage: t('app.aiSummaryFailed') || "요약을 만들지 못했습니다" };
  } catch {
    return { success: false, errorMessage: t('app.aiSummaryFailed') || "요약을 만들지 못했습니다" };
  }
}
