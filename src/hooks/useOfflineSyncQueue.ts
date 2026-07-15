"use client";

import { useState, useEffect } from "react";
import { toast } from "sonner";

interface QueueItem {
  id: string; // UUID 멱등 식별자
  action: string;
  payload: any;
  timestamp: string;
}

const DB_NAME = "cobil_offline_scm_db";
const STORE_NAME = "sync_queue";

export function useOfflineSyncQueue() {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [queueLength, setQueueLength] = useState<number>(0);

  // IndexedDB 초기화 헬퍼
  const getDB = (): Promise<IDBDatabase> => {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  };

  const getQueueFromDB = async (): Promise<QueueItem[]> => {
    try {
      const db = await getDB();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, "readonly");
        const store = transaction.objectStore(STORE_NAME);
        const request = store.getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } catch (e) {
      return [];
    }
  };

  const saveToDB = async (item: QueueItem): Promise<void> => {
    const db = await getDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const request = store.put(item);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  };

  const deleteFromDB = async (id: string): Promise<void> => {
    const db = await getDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const request = store.delete(id);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  };

  const updateQueueLength = async () => {
    const list = await getQueueFromDB();
    setQueueLength(list.length);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsOnline(navigator.onLine);

    const handleOnline = () => {
      setIsOnline(true);
      toast.success("네트워크가 복구되었습니다. IndexedDB 오프라인 데이터를 동기화합니다.");
      processOfflineQueue();
    };

    const handleOffline = () => {
      setIsOnline(false);
      toast.warning("네트워크 연결이 끊겼습니다. 오프라인 IndexedDB 보존 모드로 전환합니다.");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    updateQueueLength();

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const enqueueRequest = async (action: string, payload: any) => {
    const newItem: QueueItem = {
      id: crypto.randomUUID(),
      action,
      payload,
      timestamp: new Date().toISOString()
    };
    
    await saveToDB(newItem);
    await updateQueueLength();
    toast.info("오프라인 보존: 검수 데이터가 IndexedDB에 안전하게 영구 보존되었습니다.");
  };

  const processOfflineQueue = async () => {
    const queue = await getQueueFromDB();
    if (queue.length === 0) return;

    let successCount = 0;
    let quarantineCount = 0;
    const token = localStorage.getItem("cobil_auth_token") || "";

    const NOW = new Date().getTime();
    const LIMIT_48H = 48 * 60 * 60 * 1000;

    for (const item of queue) {
      try {
        const itemTime = new Date(item.timestamp).getTime();
        const isStale = (NOW - itemTime) > LIMIT_48H;
        
        // 48시간 이상 장기 이탈된 건은 격리 액션으로 전향
        const targetAction = isStale ? "QUARANTINE_STALE_TRX" : item.action;

        const res = await fetch("/api/scm", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({
            action: targetAction,
            payload: {
              ...item.payload,
              original_action: item.action,
              idempotency_key: item.id,
              offline_timestamp: item.timestamp
            }
          })
        });

        if (res.ok) {
          await deleteFromDB(item.id);
          if (isStale) {
            quarantineCount++;
          } else {
            successCount++;
          }
        }
      } catch (err) {
        console.error("IndexedDB 큐 동기화 실패:", item.id, err);
      }
    }

    await updateQueueLength();

    if (successCount > 0) {
      toast.success(`동기화 완료: IndexedDB 데이터 ${successCount}건이 ERP 시스템에 변동분(Delta) 병합 처리되었습니다.`);
    }
    if (quarantineCount > 0) {
      toast.warning(`[장기 이탈 격리] 48시간을 초과한 ${quarantineCount}건의 오프라인 데이터가 수동 감사 대기열로 이관 격리되었습니다.`);
    }
  };

  return {
    isOnline,
    queueLength,
    enqueueRequest,
    processOfflineQueue
  };
}


