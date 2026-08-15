"use client";

import { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import { get, set } from "idb-keyval";
import { auth } from "@/lib/firebase";
import { ApiPendingAction, flushOfflineQueue } from "./offlineDispatcher/flushProcessor";

export type { ApiPendingAction };

export function useOfflineDispatcher() {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingQueue, setPendingQueue] = useState<ApiPendingAction[]>([]);
  const [isLeader, setIsLeader] = useState<boolean>(false);

  const triggerFlush = useCallback(async () => {
    const { failedQueue } = await flushOfflineQueue();
    setPendingQueue(failedQueue);
  }, []);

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
        triggerFlush();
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
  }, [isLeader, triggerFlush]);

  // Background retry
  useEffect(() => {
    if (!isLeader || !isOnline) return;

    if (pendingQueue.length > 0) {
      triggerFlush();
    }

    const intervalId = setInterval(() => {
      get("cobil_api_offline_queue").then((q) => {
        if (q && q.length > 0) {
          triggerFlush();
        }
      });
    }, 30000);

    return () => clearInterval(intervalId);
  }, [isLeader, isOnline, pendingQueue.length, triggerFlush]);

  const dispatchApi = async (route: string, method: "POST" | "PUT" | "DELETE", body: any) => {
    if (navigator.onLine) {
      const token = await auth.currentUser?.getIdToken(true);
      if (!token) throw new Error("인증 토큰이 없습니다.");

      const res = await fetch(route, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || "API 요청 실패");
      }
      return data;
    } else {
      const action: ApiPendingAction = {
        id: Math.random().toString(36).substring(2, 9),
        apiRoute: route,
        apiMethod: method,
        body,
        timestamp: Date.now(),
      };

      const updated = [...pendingQueue, action];
      try {
        await set("cobil_api_offline_queue", updated);
        setPendingQueue(updated);
        toast.info("📱 인터넷 미연결: 작업 내역이 안전하게 오프라인 보관함에 저장되었습니다.");
        return { success: true, offlineQueued: true };
      } catch (e: any) {
        toast.error("🔥 기기 저장 공간 에러: " + e.message);
        throw e;
      }
    }
  };

  return {
    isOnline,
    pendingQueueCount: pendingQueue.length,
    dispatchApi,
  };
}
