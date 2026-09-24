"use client";

import { useEffect, useState } from "react";
import { db } from "@/lib/firebase";
import { doc, setDoc, deleteDoc, onSnapshot, collection } from "firebase/firestore";

export interface ActiveUserPresence {
  uid: string;
  userName: string;
  userEmail: string;
  editingTarget?: string;
  lastActive: number;
}

export function useRealtimePresence(docId: string, currentUser: any) {
  const [activeUsers, setActiveUsers] = useState<ActiveUserPresence[]>([]);

  useEffect(() => {
    setActiveUsers([]);
    if (!docId || !currentUser?.uid || !currentUser?.company_code || currentUser.company_code.includes("~")) {
      return;
    }

    const actualDocId = `${currentUser.company_code}~${docId}`;
    const presenceRef = doc(db, "DocumentLocks", actualDocId, "Presences", currentUser.uid);

    const updatePresence = async () => {
      try {
        await setDoc(presenceRef, {
          uid: currentUser.uid,
          userName: currentUser.user_name || "사용자",
          userEmail: currentUser.email || "",
          editingTarget: docId,
          lastActive: Date.now()
        }, { merge: true });
      } catch (err) {
        console.warn("[Presence] Update failed:", err);
      }
    };

    updatePresence();
    const interval = setInterval(updatePresence, 10000);

    const cleanup = async () => {
      try {
        await deleteDoc(presenceRef);
      } catch (err) {
        console.warn("[Presence] Cleanup failed:", err);
      }
    };

    const handleBeforeUnload = () => {
      cleanup();
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    const presencesCol = collection(db, "DocumentLocks", actualDocId, "Presences");
    const unsubscribe = onSnapshot(presencesCol, (snap) => {
      const users: ActiveUserPresence[] = [];
      const now = Date.now();
      snap.forEach((d) => {
        const data = d.data() as ActiveUserPresence;
        if (now - data.lastActive < 30000) {
          users.push(data);
        }
      });
      setActiveUsers(users);
    });

    return () => {
      clearInterval(interval);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      cleanup();
      unsubscribe();
    };
  }, [docId, currentUser?.uid, currentUser?.company_code]);

  const otherEditors = activeUsers.filter(u => u.uid !== currentUser?.uid);
  const isLockedByOthers = otherEditors.length > 0;

  return {
    activeUsers,
    otherEditors,
    isLockedByOthers
  };
}
