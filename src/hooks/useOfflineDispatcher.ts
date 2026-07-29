"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { get, set } from "idb-keyval";
import { auth } from "@/lib/firebase";

export interface ApiPendingAction {
  id: string;
  apiRoute: string;
  apiMethod: "POST" | "PUT" | "DELETE";
  body: any;
  timestamp: number;
}

export function useOfflineDispatcher() {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingQueue, setPendingQueue] = useState<ApiPendingAction[]>([]);
  const [isLeader, setIsLeader] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsOnline(navigator.onLine);

    const channel = new BroadcastChannel('offline_api_sync_channel');
    let leaderHeartbeat: NodeJS.Timeout;
    let electTimeout: NodeJS.Timeout;

    const electLeader = () => {
      const waitTime = Math.random() * 1000;
      electTimeout = setTimeout(() => {
        setIsLeader(true);
        channel.postMessage({ type: 'HEARTBEAT' });
      }, waitTime);
    };

    channel.onmessage = (event) => {
      if (event.data.type === 'HEARTBEAT') {
        setIsLeader(false);
        clearTimeout(leaderHeartbeat);
        clearTimeout(electTimeout);
        leaderHeartbeat = setTimeout(electLeader, 3000);
      }
    };

    leaderHeartbeat = setTimeout(electLeader, 1000);

    const handleOnline = () => {
      setIsOnline(true);
      toast.success("🌐 네트워크가 복구되었습니다. 보관된 API를 동기화합니다.");
      if (isLeader) {
        flushQueue();
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      toast.warning("📡 오프라인 상태입니다. 작업 내역은 로컬 큐에 보관됩니다.");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    const loadQueue = async () => {
      try {
        const savedQueue = await get("cobil_api_offline_queue");
        if (savedQueue) {
          setPendingQueue(savedQueue);
        }
      } catch (e) {
        console.error("오프라인 큐 로드 에러", e);
      }
    };
    
    loadQueue();

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      channel.close();
      clearTimeout(leaderHeartbeat);
      clearTimeout(electTimeout);
    };
  }, [isLeader]);

  // Background retry
  useEffect(() => {
    if (!isLeader || !isOnline) return;

    if (pendingQueue.length > 0) {
      flushQueue();
    }

    const intervalId = setInterval(() => {
      get("cobil_api_offline_queue").then((q) => {
        if (q && q.length > 0) {
          flushQueue();
        }
      });
    }, 30000);

    return () => clearInterval(intervalId);
  }, [isLeader, isOnline]);

  const dispatchApi = async (route: string, method: "POST" | "PUT" | "DELETE", body: any) => {
    if (navigator.onLine) {
      // Direct call
      try {
        const token = await auth.currentUser?.getIdToken(true);
        if (!token) throw new Error("인증 토큰이 없습니다.");

        const res = await fetch(route, {
          method,
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify(body)
        });

        const data = await res.json();
        if (!res.ok || data.success === false) {
          throw new Error(data.error || "API 요청 실패");
        }
        return data;
      } catch (e: any) {
        throw e;
      }
    } else {
      // Enqueue
      const action: ApiPendingAction = {
        id: Math.random().toString(36).substring(2, 9),
        apiRoute: route,
        apiMethod: method,
        body,
        timestamp: Date.now()
      };

      const updated = [...pendingQueue, action];
      try {
        await set("cobil_api_offline_queue", updated);
        setPendingQueue(updated);
        toast.info("📱 인터넷 미연결: 작업 내역이 안전하게 오프라인 보관함에 저장되었습니다.");
        // Return a mock success so UI can continue
        return { success: true, offlineQueued: true };
      } catch (e: any) {
        toast.error("🔥 기기 저장 공간 에러: " + e.message);
        throw e;
      }
    }
  };

  const flushQueue = async () => {
    if (typeof window !== "undefined" && navigator.locks) {
      await navigator.locks.request('cobil_api_sync_lock', async () => {
        await processFlush();
      });
    } else {
      await processFlush();
    }
  };

  const processFlush = async () => {
    const queue: ApiPendingAction[] | undefined = await get("cobil_api_offline_queue");
    if (!queue || queue.length === 0) return;

    let successCount = 0;
    let failedQueue: ApiPendingAction[] = [];

    for (const action of queue) {
      try {
        // [리스크 방어: 토큰 만료] 큐가 비워지는 이 시점에 가장 신선한 토큰 발급
        const token = await auth.currentUser?.getIdToken(true);
        if (!token) throw new Error("인증 토큰 갱신 불가");

        const res = await fetch(action.apiRoute, {
          method: action.apiMethod,
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify(action.body)
        });

        const data = await res.json();
        if (!res.ok || data.success === false) {
          console.error(`오프라인 큐 처리 실패 (${action.apiRoute}):`, data.error);
          if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
            toast.error(`전표 처리 실패 (서버 거부): ${data.error}`);
          } else {
            failedQueue.push(action);
          }
        } else {
          successCount++;
        }
      } catch (e) {
        console.error("Flush 에러:", e);
        failedQueue.push(action);
      }
    }

    if (successCount > 0) {
      toast.success(`✅ 오프라인 대기열 ${successCount}건이 백그라운드에서 동기화 완료되었습니다.`);
    }

    setPendingQueue(failedQueue);
    await set("cobil_api_offline_queue", failedQueue);
  };

  return {
    isOnline,
    pendingQueueCount: pendingQueue.length,
    dispatchApi
  };
}
