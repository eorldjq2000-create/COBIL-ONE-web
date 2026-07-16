"use client";

import { useState, useEffect, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { offlineDb, OfflineRequest } from "@/lib/db/offlineDb";
import { toast } from "sonner";

export function useOfflineSyncQueue() {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const isSyncingRef = useRef(false);

  // useLiveQuery를 사용해 IndexedDB 변경 사항을 컴포넌트에 즉각 반영
  const queuedRequests = useLiveQuery(() => offlineDb.offlineQueue.toArray()) || [];

  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsOnline(navigator.onLine);

    // 다중 브라우저 탭 간 동시 동기화 방지 및 하트비트 세션 감지
    const channel = new BroadcastChannel("cobil_offline_sync_channel");
    let heartbeatInterval: any = null;
    let heartbeatTimeout: any = null;

    const resetHeartbeatTimeout = () => {
      if (heartbeatTimeout) clearTimeout(heartbeatTimeout);
      heartbeatTimeout = setTimeout(() => {
        // 하트비트 6초 두절 시 리더 크래시로 판단하고 차순위 탭 권한 복구 (Leader Re-election)
        if (isSyncingRef.current) {
          console.warn("[SCM Sync] Leader heartbeat lost. Performing re-election...");
          isSyncingRef.current = false;
          setIsSyncing(false);
          // 리더가 끊겼으므로 직접 큐 처리를 시도
          handleOnline();
        }
      }, 6000);
    };

    const handleSyncMessage = (event: MessageEvent) => {
      if (event.data === "SYNC_START") {
        isSyncingRef.current = true;
        setIsSyncing(true);
        resetHeartbeatTimeout();
      } else if (event.data === "SYNC_END") {
        isSyncingRef.current = false;
        setIsSyncing(false);
        if (heartbeatTimeout) clearTimeout(heartbeatTimeout);
      } else if (event.data === "SYNC_HEARTBEAT") {
        resetHeartbeatTimeout();
      }
    };
    channel.addEventListener("message", handleSyncMessage);

    const handleOnline = () => {
      setIsOnline(true);
      toast.success("네트워크가 복구되었습니다. 오프라인 데이터를 동기화합니다.");
      
      // 대표 탭(리더)으로서 동기화 시도
      if (!isSyncingRef.current) {
        channel.postMessage("SYNC_START");
        isSyncingRef.current = true;
        setIsSyncing(true);

        // 리더 생존 하트비트 주기적 송신 기동 (2초 주기)
        heartbeatInterval = setInterval(() => {
          channel.postMessage("SYNC_HEARTBEAT");
        }, 2000);

        processOfflineQueue().finally(() => {
          if (heartbeatInterval) clearInterval(heartbeatInterval);
          channel.postMessage("SYNC_END");
          isSyncingRef.current = false;
          setIsSyncing(false);
          if (heartbeatTimeout) clearTimeout(heartbeatTimeout);
        });
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      toast.warning("네트워크 연결이 끊겼습니다. 오프라인 보존 모드로 전환합니다.");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      channel.removeEventListener("message", handleSyncMessage);
      if (heartbeatInterval) clearInterval(heartbeatInterval);
      if (heartbeatTimeout) clearTimeout(heartbeatTimeout);
      channel.close();
    };
  }, [queuedRequests]);

  const queueRequest = async (
    moduleOrAction: OfflineRequest["module"] | string,
    endpointOrPayload: string | any,
    maybePayload?: any
  ) => {
    let targetModule: OfflineRequest["module"] = "INSPECT";
    let targetEndpoint: string = "scm";
    let targetPayload: any = null;

    if (maybePayload === undefined) {
      // 2개의 인자만 전달된 경우 (하위 호환성: queueRequest(action, payload))
      targetModule = "INSPECT";
      targetEndpoint = "scm";
      targetPayload = {
        action: moduleOrAction,
        payload: endpointOrPayload
      };
    } else {
      targetModule = moduleOrAction as OfflineRequest["module"];
      targetEndpoint = endpointOrPayload as string;
      targetPayload = maybePayload;
    }

    // [보완 6] 동기화 멱등성 가드(Idempotency Key): 클라이언트 단에서 UUID 생성 바인딩
    const idempotencyKey = typeof crypto !== "undefined" && crypto.randomUUID 
      ? crypto.randomUUID() 
      : Math.random().toString(36).substring(2, 15);

    const requestPayload = {
      ...targetPayload,
      idempotency_key: idempotencyKey,
      client_timestamp: Date.now() // 충돌 해결(Conflict Resolution) 대조용 타임스탬프
    };

    const requestData: OfflineRequest = {
      module: targetModule,
      endpoint: targetEndpoint,
      payload: requestPayload,
      timestamp: Date.now(),
      attempts: 0,
    };

    if (!navigator.onLine) {
      // 오프라인인 경우 IndexedDB에 즉시 보존하여 브라우저 동결 현상 방지
      await offlineDb.offlineQueue.add(requestData);
      toast.info(`[SCM 오프라인 보존] ${targetModule} 데이터가 안전하게 저장되었습니다.`);
      return { status: "STORED_OFFLINE", data: requestData };
    }

    try {
      // localStorage 사용을 전면 차단하고 BFF 쿠키 자동 전달을 활용
      const response = await fetch(`/api/proxy/${targetEndpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestPayload),
      });
      const resData = await response.json();
      return { status: "ONLINE_PROCESSED", data: resData };
    } catch (err) {
      await offlineDb.offlineQueue.add(requestData);
      toast.warning("[SCM 일시 오류] 네트워크 요청 실패로 데이터를 로컬 보존 처리합니다.");
      return { status: "FALLBACK_STORED_OFFLINE", error: err };
    }
  };

  const processOfflineQueue = async () => {
    if (queuedRequests.length === 0) return;

    for (const request of queuedRequests) {
      try {
        const updatedAttempts = request.attempts + 1;
        await offlineDb.offlineQueue.update(request.id!, { attempts: updatedAttempts });

        // [충돌 해결: Server-Wins 알고리즘 접목]
        const conflictCheck = await fetch(`/api/proxy/scm/check-version`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            module: request.module,
            payload: request.payload
          })
        });

        if (conflictCheck.ok) {
          const { serverLastUpdated } = await conflictCheck.json();
          if (serverLastUpdated && serverLastUpdated > request.timestamp) {
            console.warn(`[SCM Conflict] Server-Wins 적용: ID #${request.id} 건은 서버 데이터와 충돌하여 자동 반영을 스킵합니다.`);
            toast.error(`[동기화 충돌] ${request.module} 모듈의 일부 오프라인 데이터가 서버의 최신 정보와 충돌하여 격리되었습니다.`);
            
            await offlineDb.deadLetterQueue.add(request);
            await offlineDb.offlineQueue.delete(request.id!);
            continue;
          }
        }

        // BFF API 프록시 경로로 요청 전송
        const response = await fetch(`/api/proxy/${request.endpoint}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request.payload),
        });

        if (response.ok) {
          await offlineDb.offlineQueue.delete(request.id!);
          console.log(`[SCM Sync Complete] Handled request ID #${request.id} for module ${request.module}`);
        } else if (updatedAttempts >= 5) {
          console.error(`[SCM Sync Poison Message] Dequeued failed transaction #${request.id} to Dead Letter Queue.`);
          toast.error(`[동기화 실패] 오류가 지속되는 일부 데이터를 DLQ로 격리 보존했습니다.`);
          
          await offlineDb.deadLetterQueue.add(request);
          await offlineDb.offlineQueue.delete(request.id!);
        }
      } catch (error) {
        console.error(`[SCM Background Sync Failure] Error processing queue ID ${request.id}: `, error);
      }
    }
  };

  return {
    queueRequest,
    processOfflineQueue,
    queuedCount: queuedRequests.length,
    isOnline,
    isSyncing,
    queueLength: queuedRequests.length,
    enqueueRequest: queueRequest,
  };
}
