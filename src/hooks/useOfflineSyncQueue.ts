"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { doc, updateDoc, addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";

export interface PendingAction {
  id: string;
  type: "CREATE" | "UPDATE";
  collectionName: string;
  companyCode: string;
  docId?: string;
  data: any;
  timestamp: number;
}

export function useOfflineSyncQueue() {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingQueue, setPendingQueue] = useState<PendingAction[]>([]);

  // 1. 온라인 / 오프라인 감지 및 IndexedDB 큐 복원
  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsOnline(navigator.onLine);

    const handleOnline = () => {
      setIsOnline(true);
      toast.success("🌐 네트워크가 복구되었습니다. 오프라인 동기화를 진행합니다.");
      flushQueue();
    };

    const handleOffline = () => {
      setIsOnline(false);
      toast.warning("📡 네트워크 연결이 끊겼습니다. 오프라인 저장 모드로 전환됩니다.");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // 로컬 스토리지 큐 복원
    const savedQueue = localStorage.getItem("cobil_offline_sync_queue");
    if (savedQueue) {
      try {
        setPendingQueue(JSON.parse(savedQueue));
      } catch (e) {
        console.error("오프라인 큐 로드 에러", e);
      }
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // 2. 오프라인 액션 저장
  const enqueueAction = (action: Omit<PendingAction, "id" | "timestamp">) => {
    const item: PendingAction = {
      ...action,
      id: Math.random().toString(36).substring(2, 9),
      timestamp: Date.now()
    };

    const updated = [...pendingQueue, item];
    setPendingQueue(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("cobil_offline_sync_queue", JSON.stringify(updated));
    }
    toast.info("📱 인터넷 미연결: 액션이 로컬 보관함에 안전하게 저장되었습니다.");
  };

  // 3. 온라인 복구 시 Firestore 자동 안전 병합 (Auto Sync)
  const flushQueue = async () => {
    const savedQueue = localStorage.getItem("cobil_offline_sync_queue");
    if (!savedQueue) return;

    const queue: PendingAction[] = JSON.parse(savedQueue);
    if (queue.length === 0) return;

    let successCount = 0;
    for (const action of queue) {
      try {
        if (action.type === "CREATE") {
          await addDoc(collection(db, "Companies", action.companyCode, action.collectionName), {
            ...action.data,
            created_at: serverTimestamp(),
            synced_at: new Date().toISOString()
          });
        } else if (action.type === "UPDATE" && action.docId) {
          await updateDoc(doc(db, "Companies", action.companyCode, action.collectionName, action.docId), {
            ...action.data,
            updated_at: serverTimestamp()
          });
        }
        successCount++;
      } catch (e) {
        console.error("동기화 실패 전표:", action, e);
      }
    }

    if (successCount > 0) {
      toast.success(`✅ 오프라인 전표 ${successCount}건이 Firestore에 안전하게 자동 병합되었습니다.`);
      setPendingQueue([]);
      localStorage.removeItem("cobil_offline_sync_queue");
    }
  };

  const enqueueRequest = (typeOrAction: any, payloadData?: any) => {
    let actionItem: Omit<PendingAction, "id" | "timestamp">;
    if (typeof typeOrAction === "string") {
      actionItem = {
        type: "CREATE",
        collectionName: typeOrAction,
        companyCode: payloadData?.company_code || payloadData?.companyCode || "default",
        data: payloadData || {}
      };
    } else {
      actionItem = typeOrAction;
    }
    enqueueAction(actionItem);
  };

  return {
    isOnline,
    pendingQueueCount: pendingQueue.length,
    queueLength: pendingQueue.length,
    enqueueAction,
    enqueueRequest,
    flushQueue
  };
}
