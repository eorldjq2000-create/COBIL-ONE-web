"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { db } from "@/lib/firebase";
import { collection, query, orderBy, onSnapshot, addDoc, serverTimestamp, doc, getDoc, updateDoc } from "firebase/firestore";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { getPlanLimits } from "@/lib/planLimits";
import { useApiClient } from "@/lib/apiClient";

export interface Message {
  id: string;
  text: string;
  image_url?: string;
  sender_id: string;
  sender_name: string;
  created_at: any;
}

export interface Meeting {
  id: string;
  title: string;
  status: "ongoing" | "completed";
  created_at: any;
  date?: string;
  summary?: string;
}

export function useMeetingRoom(meetingId: string) {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const router = useRouter();

  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!appUser?.company_code || !meetingId) return;

    // Fetch Meeting Info
    const meetingRef = doc(db, "Companies", appUser.company_code, "Meetings", meetingId);
    const unsubscribeMeeting = onSnapshot(meetingRef, async (docSnap) => {
      if (docSnap.exists()) {
        const data = { id: docSnap.id, ...docSnap.data() } as Meeting;
        setMeeting(data);

        // 지난 날짜 + 아직 진행중이면 자동 종료 (미래 날짜는 그대로 둠)
        const todayKST = new Date(new Date().getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
        if (data.status === 'ongoing' && data.date && data.date < todayKST) {
          await updateDoc(meetingRef, { status: 'completed', ended_at: serverTimestamp(), auto_closed: true });
        }
      } else {
        toast.error("존재하지 않는 회의방입니다.");
        router.push("/meetings");
      }
      setIsLoading(false);
    }, (error) => {
      console.error("Meeting doc snapshot error:", error);
      toast.error("회의실 정보를 불러오지 못했습니다. 오프라인이거나 권한이 없을 수 있습니다.");
      setIsLoading(false);
    });

    // Fetch Messages
    const q = query(
      collection(db, "Companies", appUser.company_code, "Meetings", meetingId, "Messages"),
      orderBy("created_at", "asc")
    );

    const unsubscribeMessages = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Message[];
      setMessages(data);
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 100);
    }, (error) => {
      console.error("Messages snapshot error:", error);
      toast.error("메시지를 불러오지 못했습니다. 오프라인 상태일 수 있습니다.");
    });

    return () => {
      unsubscribeMeeting();
      unsubscribeMessages();
    };
  }, [appUser?.company_code, meetingId, router]);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || !appUser?.company_code || meeting?.status === 'completed') return false;

    setIsSending(true);
    try {
      await addDoc(collection(db, "Companies", appUser.company_code, "Meetings", meetingId, "Messages"), {
        text: text.trim(),
        sender_id: appUser.uid,
        sender_name: appUser.user_name,
        created_at: serverTimestamp()
      });
      return true;
    } catch (error) {
      console.error(error);
      toast.error("메시지 전송 실패");
      return false;
    } finally {
      setIsSending(false);
    }
  }, [appUser, meeting?.status, meetingId]);

  const uploadImage = useCallback(async (file: File) => {
    if (!file || !appUser?.company_code || meeting?.status === 'completed') return false;

    if (!file.type.startsWith("image/")) {
      toast.error("이미지 파일만 업로드 가능합니다.");
      return false;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("5MB 이하의 이미지만 업로드 가능합니다.");
      return false;
    }

    return new Promise<boolean>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64String = reader.result as string;
        try {
          await addDoc(collection(db, "Companies", appUser.company_code, "Meetings", meetingId, "Messages"), {
            text: "[이미지 업로드됨]",
            image_url: base64String,
            sender_id: appUser.uid,
            sender_name: appUser.user_name,
            created_at: serverTimestamp()
          });
          resolve(true);
        } catch (error) {
          console.error("Image upload error", error);
          toast.error("이미지 업로드 실패 (용량이 너무 클 수 있습니다.)");
          resolve(false);
        }
      };
      reader.readAsDataURL(file);
    });
  }, [appUser, meeting?.status, meetingId]);

  const endMeeting = useCallback(async () => {
    if (!confirm("회의를 종료하시겠습니까? (종료 후에도 AI 요약을 진행할 수 있습니다)")) return false;
    if (!appUser?.company_code) return false;

    try {
      const meetingRef = doc(db, "Companies", appUser.company_code, "Meetings", meetingId);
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
  }, [appUser?.company_code, meetingId]);

  const summarizeMeeting = useCallback(async () => {
    if (!confirm("AI 요약을 시작하시겠습니까?")) return false;
    if (!appUser?.company_code) return false;

    setIsSummarizing(true);

    try {
      // AI 토큰 잔여량 사전 체크 (10 Tokens)
      const companyRef = doc(db, "Companies", appUser.company_code);
      const companySnap = await getDoc(companyRef);
      const companyData = companySnap.data();

      const currentTokens = companyData?.ai_token_balance ?? 10000;
      if (currentTokens < 10) {
        toast.error("AI 잔여 토큰이 부족합니다. (최소 10 Tokens 필요) 결제 및 구독 관리 페이지에서 AI 토큰을 충전해 주세요.");
        setIsSummarizing(false);
        return false;
      }

      // API 라우트로 요약 요청 (Gemini)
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

      const meetingRef = doc(db, "Companies", appUser.company_code, "Meetings", meetingId);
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
  }, [appUser, meetingId, messages, apiFetch]);

  return {
    meeting,
    messages,
    isLoading,
    isSending,
    isSummarizing,
    messagesEndRef,
    sendMessage,
    uploadImage,
    endMeeting,
    summarizeMeeting
  };
}
