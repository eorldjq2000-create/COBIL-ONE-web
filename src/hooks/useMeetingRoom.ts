"use client";

import { useState, useEffect, useRef } from "react";
import { db } from "@/lib/firebase";
import { collection, query, orderBy, onSnapshot, serverTimestamp, doc, updateDoc } from "firebase/firestore";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useApiClient } from "@/lib/apiClient";
import { Message, Meeting } from "./meetingRoom/types";
import { useMeetingMessages } from "./meetingRoom/useMeetingMessages";
import { useMeetingAiSummary } from "./meetingRoom/useMeetingAiSummary";

export type { Message, Meeting };

export function useMeetingRoom(meetingId: string) {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const router = useRouter();

  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(true);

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
      const data = snapshot.docs.map(docSnap => ({
        id: docSnap.id,
        ...docSnap.data()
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

  const { isSending, sendMessage, uploadImage } = useMeetingMessages({
    meetingId,
    meeting,
    company_code: appUser?.company_code ?? undefined,
    userUid: appUser?.uid,
    userName: appUser?.user_name
  });

  const { isSummarizing, endMeeting, summarizeMeeting } = useMeetingAiSummary({
    meetingId,
    messages,
    company_code: appUser?.company_code ?? undefined,
    apiFetch
  });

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
