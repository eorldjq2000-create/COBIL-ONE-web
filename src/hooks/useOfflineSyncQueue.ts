"use client";

import { useEffect, useState, useRef, useMemo } from "react";
import { toast } from "sonner";
import { get, set } from "idb-keyval";
import { PendingAction } from "./offline-sync/types";
import { processEnqueue } from "./offline-sync/processEnqueue";
import { processFlush } from "./offline-sync/processFlush";
import { visiblePendingQueue } from "./offline-sync/pendingQueueView.logic";

export type { PendingAction };

export function useOfflineSyncQueue() {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingQueue, setPendingQueue] = useState<PendingAction[]>([]);
  const [isLeader, setIsLeader] = useState<boolean>(false);
  const [timeSync, setTimeSync] = useState<{ baseServerTime: number; basePerfTime: number } | null>(null);

  const isLeaderRef = useRef<boolean>(false);

  const updateIsLeader = (val: boolean) => {
    isLeaderRef.current = val;
    setIsLeader(val);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsOnline(navigator.onLine);

    const channel = new BroadcastChannel('offline_sync_channel');
    let leaderHeartbeat: NodeJS.Timeout;
    let electTimeout: NodeJS.Timeout;

    const electLeader = () => {
      const waitTime = Math.random() * 1000;
      electTimeout = setTimeout(() => {
        updateIsLeader(true);
        channel.postMessage({ type: 'HEARTBEAT' });
      }, waitTime);
    };

    channel.onmessage = (event) => {
      if (event.data.type === 'HEARTBEAT') {
        updateIsLeader(false);
        clearTimeout(leaderHeartbeat);
        clearTimeout(electTimeout);
        leaderHeartbeat = setTimeout(electLeader, 3000); 
      }
    };

    leaderHeartbeat = setTimeout(electLeader, 1000);

    const syncServerTime = async () => {
      if (!navigator.onLine) return;
      try {
        const res = await fetch(window.location.origin, { method: "HEAD", cache: "no-store" });
        const dateHeader = res.headers.get("date");
        if (dateHeader) {
          const sTime = new Date(dateHeader).getTime();
          setTimeSync({ baseServerTime: sTime, basePerfTime: performance.now() });
          localStorage.setItem("lastKnownServerTime", sTime.toString());
        }
      } catch (e) {
        console.warn("Time sync fetch failed:", e);
      }
    };

    syncServerTime();

    const handleOnline = () => {
      setIsOnline(true);
      toast.success("🌐 네트워크가 복구되었습니다.");
      syncServerTime();
      if (isLeaderRef.current) {
        flushQueue();
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      toast.warning("📡 네트워크 연결이 끊겼습니다. 오프라인 로컬 큐에 보존합니다.");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    
    const loadQueue = async () => {
      try {
        const savedQueue = await get("cobil_offline_sync_queue");
        if (savedQueue) {
          const now = Date.now();
          const cleaned = (savedQueue as any[]).filter(q => !q._flushedAt || (now - q._flushedAt < 5000));
          setPendingQueue(cleaned);
        }
      } catch (e) {
        console.error("오프라인 큐 로드 에러", e);
      }
    };
    
    loadQueue();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
         if (isLeaderRef.current) flushQueue();
      }
    };
    
    window.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', () => {
       if (pendingQueue.length > 0) {
         set("cobil_offline_sync_queue", pendingQueue).catch(()=>{});
       }
    });

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("offline_queue_updated", loadQueue);
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      channel.close();
      clearTimeout(leaderHeartbeat);
      clearTimeout(electTimeout);
    };
  }, []);

  useEffect(() => {
    if (!isLeader || !isOnline) return;

    if (pendingQueue.length > 0) {
      flushQueue();
    }

    const intervalId = setInterval(() => {
      get("cobil_offline_sync_queue").then((q) => {
        if (q && q.length > 0) {
          flushQueue();
        }
      });
    }, 30000);

    return () => clearInterval(intervalId);
  }, [isLeader, isOnline]);

  const enqueueAction = async (action: Omit<PendingAction, "id" | "timestamp">) => {
    if (typeof window !== "undefined" && navigator.locks) {
      await navigator.locks.request('cobil_offline_sync_lock', async () => {
        await processEnqueue(action, pendingQueue, setPendingQueue);
      });
    } else {
      await processEnqueue(action, pendingQueue, setPendingQueue);
    }
  };

  const flushQueue = async () => {
    if (typeof window !== "undefined" && navigator.locks) {
      await navigator.locks.request('cobil_offline_sync_lock', async () => {
        await processFlush(setPendingQueue);
      });
    } else {
      await processFlush(setPendingQueue);
    }
  };

  const visibleQueue = useMemo(() => visiblePendingQueue(pendingQueue), [pendingQueue]);

  return {
    isOnline,
    pendingQueue: visibleQueue,
    pendingQueueCount: visibleQueue.length,
    enqueueAction,
    flushQueue
  };
}
