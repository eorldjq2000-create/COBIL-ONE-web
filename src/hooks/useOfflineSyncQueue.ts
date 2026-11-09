"use client";

import { useEffect, useState, useRef, useMemo, useCallback } from "react";
import { toast } from "sonner";
import type { PendingAction } from "./offline-sync/types";
import { processEnqueue } from "./offline-sync/processEnqueue";
import { processFlush } from "./offline-sync/processFlush";
import { visiblePendingQueue } from "./offline-sync/pendingQueueView.logic";
import {
  loadQueueForScope,
  getBroadcastChannelName,
  withQueueLock,
} from "./offline-sync/queueStore";

export type { PendingAction };

export interface UseOfflineSyncQueueOptions {
  authUserId?: string | null;
  companyId?: string | null;
  branchId?: string | null;
}

export function useOfflineSyncQueue(options?: UseOfflineSyncQueueOptions) {
  const authUserId = options?.authUserId ?? null;
  const companyId = options?.companyId ?? null;
  const branchId = options?.branchId ?? null;

  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingQueue, setPendingQueue] = useState<PendingAction[]>([]);
  const [isLeader, setIsLeader] = useState<boolean>(false);
  const isLeaderRef = useRef<boolean>(false);

  const updateIsLeader = (val: boolean) => {
    isLeaderRef.current = val;
    setIsLeader(val);
  };

  const reloadQueue = useCallback(async () => {
    try {
      const items = await loadQueueForScope(authUserId, companyId);
      setPendingQueue(items);
    } catch (e) {
      console.error("오프라인 큐 로드 에러", e);
    }
  }, [authUserId, companyId]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsOnline(navigator.onLine);
    const channelName = getBroadcastChannelName(authUserId, companyId);
    const channel = new BroadcastChannel(channelName);
    let leaderHeartbeat: NodeJS.Timeout;
    let electTimeout: NodeJS.Timeout;

    const electLeader = () => {
      const waitTime = Math.random() * 1000;
      electTimeout = setTimeout(() => {
        updateIsLeader(true);
        channel.postMessage({ type: "HEARTBEAT" });
      }, waitTime);
    };

    channel.onmessage = (event) => {
      if (event.data?.type === "HEARTBEAT") {
        updateIsLeader(false);
        clearTimeout(leaderHeartbeat);
        clearTimeout(electTimeout);
        leaderHeartbeat = setTimeout(electLeader, 3000);
      }
    };

    leaderHeartbeat = setTimeout(electLeader, 1000);

    const handleOnline = () => {
      setIsOnline(true);
      toast.success("🌐 네트워크가 복구되었습니다.");
      if (isLeaderRef.current) flushQueue();
    };

    const handleOffline = () => {
      setIsOnline(false);
      toast.warning("📡 네트워크 연결이 끊겼습니다. 오프라인 로컬 큐에 보존합니다.");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("offline_queue_updated", reloadQueue);

    reloadQueue();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && navigator.onLine && isLeaderRef.current) {
        flushQueue();
      }
    };
    window.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("offline_queue_updated", reloadQueue);
      window.removeEventListener("visibilitychange", handleVisibilityChange);
      channel.close();
      clearTimeout(leaderHeartbeat);
      clearTimeout(electTimeout);
    };
  }, [authUserId, companyId, reloadQueue]);

  const enqueueAction = async (action: Omit<PendingAction, "id" | "timestamp">) => {
    await withQueueLock(authUserId, companyId, async () => {
      await processEnqueue(action, pendingQueue, setPendingQueue, {
        authUserId,
        companyId,
        branchId,
      });
    });
  };

  const flushQueue = async () => {
    await withQueueLock(authUserId, companyId, async () => {
      await processFlush(setPendingQueue, { authUserId, companyId });
    });
  };

  useEffect(() => {
    if (!isLeader || !isOnline) return;
    if (pendingQueue.length > 0) flushQueue();
    const intervalId = setInterval(() => {
      loadQueueForScope(authUserId, companyId).then((q) => {
        if (q && q.length > 0) flushQueue();
      });
    }, 30000);
    return () => clearInterval(intervalId);
  }, [isLeader, isOnline, authUserId, companyId]);

  const visibleQueue = useMemo(() => visiblePendingQueue(pendingQueue), [pendingQueue]);

  return {
    isOnline,
    pendingQueue: visibleQueue,
    pendingQueueCount: visibleQueue.length,
    enqueueAction,
    flushQueue,
  };
}
