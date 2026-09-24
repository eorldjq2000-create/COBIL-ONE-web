"use client";

import { useCallback } from "react";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useApiClient } from "@/lib/apiClient";
import { toast } from "sonner";
import { logCollaborationActivity } from "@/lib/collaborationActivity";

export function useCompanyMeetings() {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();

  const saveCompanyEvent = useCallback(async (params: {
    editingEventId?: string | null;
    title: string;
    description: string;
    startDate: string;
    endDate: string;
    color: string;
    isMeetingRoom: boolean;
  }) => {
    const company_code = appUser?.company_code;
    if (!params.title.trim()) {
      toast.error("전사 일정 제목을 입력해 주세요.");
      return false;
    }
    if (!params.startDate) {
      toast.error("시작 일자를 선택해 주세요.");
      return false;
    }
    if (!company_code) {
      toast.error("회사 정보가 확인되지 않습니다.");
      return false;
    }

    try {
      let createdMeetingId: string | undefined = undefined;

      // 신규 등록 + 화상회의 연결 체크 시 Meetings 문서 먼저 선 생성 (status="ongoing")
      if (!params.editingEventId && params.isMeetingRoom) {
        const meetingRef = await addDoc(collection(db, "Companies", company_code, "Meetings"), {
          title: params.title.trim(),
          time: "종일",
          host_uid: appUser?.uid || "",
          host: appUser?.user_name || "담당자",
          status: "ongoing",
          date: params.startDate,
          aiSummary: "WebSpeech AI 실시간 회의록 대기 중입니다.",
          created_at: serverTimestamp(),
        });
        createdMeetingId = meetingRef.id;
      }

      const res = await apiFetch("/api/collaboration/calendar", {
        method: "POST",
        body: JSON.stringify({
          action: params.editingEventId ? "update" : "create",
          eventId: params.editingEventId,
          eventData: {
            title: params.title.trim(),
            description: params.description.trim(),
            date: params.startDate,
            end_date: params.endDate || params.startDate,
            color: params.color,
            branch_id: "공통", // 전사 공유 일정으로 자동 설정
            ...(params.isMeetingRoom && createdMeetingId ? { is_meeting: true, meeting_id: createdMeetingId } : {}),
          },
        }),
      });
      if (!res.ok) throw new Error("API failed");

      // 신규 등록 시에만 활동 로그 기록 (수정 제외)
      if (!params.editingEventId) {
        logCollaborationActivity(company_code, {
          type: "EVENT_CREATED",
          actor_name: appUser?.user_name || "사용자",
          target_title: params.title.trim(),
          branch_id: "공통",
        }).catch(console.error);
      }

      toast.success(params.editingEventId ? "전사 일정이 수정되었습니다." : "전사 공개 일정이 등록되었습니다.");
      return true;
    } catch (error: any) {
      console.error("전사 일정 저장 오류:", error);
      toast.error(error?.message || "전사 일정 저장 실패");
      return false;
    }
  }, [appUser, apiFetch]);

  const deleteCompanyEvent = useCallback(async (eventId: string) => {
    if (!confirm("이 전사 일정을 삭제하시겠습니까?")) return false;
    try {
      const res = await apiFetch(`/api/dashboard/events?eventId=${eventId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete event");
      toast.success("전사 일정이 삭제되었습니다.");
      return true;
    } catch (error) {
      console.error(error);
      toast.error("삭제 실패");
      return false;
    }
  }, [apiFetch]);

  return {
    saveCompanyEvent,
    deleteCompanyEvent,
  };
}
