import { useState, useCallback } from "react";
import { db } from "@/lib/firebase";
import { serverTimestamp, doc, getDoc, updateDoc } from "firebase/firestore";
import { toast } from "sonner";
import { Message } from "./types";

interface UseMeetingAiSummaryProps {
  meetingId: string;
  messages: Message[];
  company_code?: string;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
}

export function useMeetingAiSummary({
  meetingId,
  messages,
  company_code,
  apiFetch
}: UseMeetingAiSummaryProps) {
  const [isSummarizing, setIsSummarizing] = useState(false);

  const endMeeting = useCallback(async () => {
    if (!confirm("회의를 종료하시겠습니까? (종료 후에도 AI 요약을 진행할 수 있습니다)")) return false;
    if (!company_code) return false;

    try {
      const meetingRef = doc(db, "Companies", company_code, "Meetings", meetingId);
      await updateDoc(meetingRef, {
        status: "completed",
        ended_at: serverTimestamp()
      });
      toast.success("회의가 종료되었습니다.");
      return true;
    } catch (error) {
      console.error(error);
      toast.error("회의 종료 실패");
      return false;
    }
  }, [company_code, meetingId]);

  const summarizeMeeting = useCallback(async () => {
    if (!confirm("AI 요약을 시작하시겠습니까?")) return false;
    if (!company_code) return false;

    setIsSummarizing(true);

    try {
      const companyRef = doc(db, "Companies", company_code);
      const companySnap = await getDoc(companyRef);
      const companyData = companySnap.data();

      const currentTokens = companyData?.ai_token_balance ?? 10000;
      if (currentTokens < 10) {
        toast.error("AI 잔여 토큰이 부족합니다. (최소 10 Tokens 필요) 결제 및 구독 관리 페이지에서 AI 토큰을 충전해 주세요.");
        setIsSummarizing(false);
        return false;
      }

      let promptText = "다음은 우리 회사의 실시간 회의(채팅) 기록입니다. 이 내용을 바탕으로 전문적이고 깔끔한 회의록을 작성해주세요.\n\n";
      promptText += "--- 회의 기록 ---\n";

      const contents: any[] = [];
      const textParts: string[] = [];

      messages.forEach(data => {
        if (data.image_url && typeof data.image_url === 'string') {
          textParts.push(`[${data.sender_name}님이 회의 자료(이미지)를 업로드했습니다]`);
          try {
            const match = data.image_url.match(/^data:(image\/[a-zA-Z]+);base64,(.+)$/);
            if (match) {
              contents.push({
                inlineData: {
                  data: match[2],
                  mimeType: match[1]
                }
              });
            }
          } catch (e) {
            console.error("Image parse error", e);
          }
        } else {
          textParts.push(`${data.sender_name}: ${data.text}`);
        }
      });

      promptText += textParts.join("\n");
      promptText += "\n------------------\n\n";
      promptText += "요청사항:\n";
      promptText += "1. 핵심 안건 및 회의 주제 요약\n";
      promptText += "2. 주요 논의 및 결정 사항\n";
      promptText += "3. 향후 계획 (담당자가 있다면 반드시 명시)\n";
      promptText += "4. 만약 첨부된 회의 자료(이미지)가 있다면, 그 속의 내용(그래프, 화이트보드, 문서 텍스트 등)을 시각적으로 읽어내어 요약에 반드시 반영할 것.\n";
      promptText += "5. 불필요한 인사말이나 잡담은 제외하고 마크다운 형식으로 보기 좋게 정리해줘.";

      contents.unshift({ text: promptText });

      const response = await apiFetch("/api/summarize", {
        method: "POST",
        body: JSON.stringify({ contents })
      });

      let data;
      const contentType = response.headers.get("content-type");
      if (contentType && contentType.includes("application/json")) {
        data = await response.json();
      } else {
        const text = await response.text();
        throw new Error(`서버 응답 오류 (${response.status}): ${text.slice(0, 50)}...`);
      }

      if (!response.ok) {
        throw new Error(data?.error || `API 요약 요청 실패 (${response.status})`);
      }

      const summary = data.summary;

      const meetingRef = doc(db, "Companies", company_code, "Meetings", meetingId);
      await updateDoc(meetingRef, {
        summary: summary,
      });

      toast.success("성공적으로 요약되었습니다!");
      return true;
    } catch (error: any) {
      console.error(error);
      toast.error(`AI 요약 실패: ${error.message}`);
      return false;
    } finally {
      setIsSummarizing(false);
    }
  }, [company_code, meetingId, messages, apiFetch]);

  return {
    isSummarizing,
    endMeeting,
    summarizeMeeting
  };
}
