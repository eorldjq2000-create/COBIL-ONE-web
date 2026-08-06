"use client";

import { useState, useEffect } from "react";
import { collection, query, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { getDemoEvents } from "@/lib/demoData";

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
  const { isDemoMode } = useFeatureFlags();
  const [events, setEvents] = useState<CompanyEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);

  useEffect(() => {
    if (!appUser?.company_code && !isDemoMode) {
      setLoadingEvents(false);
      return;
    }

    if (isDemoMode) {
      const demoList = getDemoEvents(appUser?.user_name || "데모 사용자") as any;
      const companyWideEvents = demoList.filter(
        (e: any) => e.branch_id === "공통" || e.branch_id === "common"
      );
      setEvents(companyWideEvents);
      setLoadingEvents(false);
      return;
    }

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
  }, [appUser?.company_code, appUser?.user_name, isDemoMode]);

  return { events, loadingEvents };
}
