"use client";

import { useState, useEffect, useCallback } from "react";
import { collection, query, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { getDemoEvents } from "@/lib/demoData";
import { useApiClient } from "@/lib/apiClient";
import { toast } from "sonner";

export interface CompanyEvent {
  id: string;
  title: string;
  description: string;
  date: string; // YYYY-MM-DD
  end_date?: string; // YYYY-MM-DD
  color: string;
  created_by: string;
  uid?: string;
  branch_id?: string;
  is_meeting?: boolean;
  meeting_id?: string;
}

export function useCompanyEvents() {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const { isDemoMode } = useFeatureFlags();
  const [events, setEvents] = useState<CompanyEvent[]>([]);
  const [allEvents, setAllEvents] = useState<CompanyEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);

  useEffect(() => {
    if (!db || !appUser?.company_code) {
      setLoadingEvents(false);
      return;
    }

    const company_code = appUser.company_code;
    const q = query(collection(db, "Companies", company_code, "Events"));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const loadedEvents = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as CompanyEvent[];

        setAllEvents(loadedEvents);
        // 회사 공용 캘린더: branch_id === '공통' 또는 'common' 전사 공개 일정만 필터링
        const companyWideEvents = loadedEvents.filter(
          (e) => e.branch_id === "공통" || e.branch_id === "common"
        );
        setEvents(companyWideEvents);
        setLoadingEvents(false);
      },
      (error) => {
        console.error("Error fetching company events:", error);
        setLoadingEvents(false);
      }
    );

    return () => unsubscribe();
  }, [appUser?.company_code]);

  const saveEvent = useCallback(async (eventData: {
    eventId?: string | null;
    title: string;
    description?: string;
    startDate: string;
    endDate?: string;
    color: string;
    branchId?: string;
  }) => {
    const company_code = appUser?.company_code;
    if (!eventData.title.trim()) {
      toast.error("일정 제목을 입력해 주세요.");
      return false;
    }
    if (!eventData.startDate) {
      toast.error("시작 일자를 선택해 주세요.");
      return false;
    }
    if (!company_code) {
      toast.error("회사 정보가 확인되지 않습니다. 다시 로그인해 주세요.");
      return false;
    }

    try {
      const res = await apiFetch("/api/collaboration/calendar", {
        method: "POST",
        body: JSON.stringify({
          action: eventData.eventId ? "update" : "create",
          eventId: eventData.eventId,
          eventData: {
            title: eventData.title.trim(),
            description: (eventData.description || "").trim(),
            date: eventData.startDate,
            end_date: eventData.endDate || eventData.startDate,
            color: eventData.color,
            branch_id: eventData.branchId || (appUser as any)?.branch_id || appUser?.branch || "HQ",
          }
        })
      });
      if (!res.ok) throw new Error("API failed");
      toast.success(eventData.eventId ? "일정이 수정되었습니다." : "일정이 추가되었습니다.");
      return true;
    } catch (error: any) {
      console.error("일정 저장 오류:", error);
      toast.error(error?.message || (eventData.eventId ? "일정 수정 실패" : "일정 추가 실패"));
      return false;
    }
  }, [appUser, apiFetch]);

  const deleteEvent = useCallback(async (eventId: string) => {
    if (!confirm("이 일정을 삭제하시겠습니까?")) return false;
    const company_code = appUser?.company_code;
    if (!company_code) return false;
    try {
      const res = await apiFetch(`/api/dashboard/events?eventId=${eventId}`, {
        method: "DELETE"
      });
      if (!res.ok) throw new Error("Failed to delete event");
      toast.success("일정이 삭제되었습니다.");
      return true;
    } catch (error) {
      console.error(error);
      toast.error("삭제 실패");
      return false;
    }
  }, [appUser?.company_code, apiFetch]);

  const demoList = getDemoEvents(appUser?.user_name || "데모 사용자") as any[];
  const companyWideDemoEvents = demoList.filter(
    (e: any) => e.branch_id === "공통" || e.branch_id === "common"
  );
  const finalEvents = isDemoMode ? [...companyWideDemoEvents, ...events] : events;
  const finalAllEvents = isDemoMode ? [...demoList, ...allEvents] : allEvents;

  return { 
    events: finalEvents, 
    allEvents: finalAllEvents,
    loadingEvents, 
    saveEvent, 
    deleteEvent 
  };
}
