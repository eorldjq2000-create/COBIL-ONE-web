"use client";

import { useState, useEffect } from "react";
import { collection, query, orderBy, limit, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { DEMO_ACTIVITIES } from "@/lib/demoData";
import { CollaborationActivityType } from "@/lib/collaborationActivity";

export interface ActivityItem {
  id: string;
  type: CollaborationActivityType;
  actor_name: string;
  target_title: string;
  branch_id?: string;
  created_at?: any;
}

export function useCollaborationActivity() {
  const { appUser } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(true);

  useEffect(() => {
    if (!db || !appUser?.company_code) {
      setLoadingActivities(false);
      return;
    }

    const company_code = appUser.company_code;
    const colRef = collection(db, "Companies", company_code, "CollaborationActivity");
    const q = query(colRef, orderBy("created_at", "desc"), limit(8));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as ActivityItem[];
        setActivities(items);
        setLoadingActivities(false);
      },
      (error) => {
        console.error("Error subscribing to collaboration activities:", error);
        setLoadingActivities(false);
      }
    );

    return () => unsubscribe();
  }, [appUser?.company_code]);

  const finalActivities = isDemoMode
    ? [...(DEMO_ACTIVITIES as ActivityItem[]), ...activities].slice(0, 8)
    : activities;

  return { activities: finalActivities, loadingActivities };
}
