"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { doc, setDoc, updateDoc, addDoc, collection, serverTimestamp, getDoc } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";
import { get, set } from "idb-keyval";

export interface PendingAction {
  id: string;
  type: "CREATE" | "UPDATE" | "SET";
  collectionName: string;
  companyCode?: string;
  docId?: string;
  data: any;
  timestamp: number;
  app_schema_version?: number; // 🚀 [Phase 11.0] 큐 버전 각인
}

// 🚀 [Phase 11.0 - 1. 스키마 업데이트 충돌 방어 (Migration Registry)]
const APP_SCHEMA_VERSION = 2; // 현재 앱의 최신 스키마 버전

const schemaMigrations: Record<number, (payload: any) => any> = {
  1: (v1Payload) => ({ 
    ...v1Payload, 
    app_version: 2, 
    // 예시: v2에서 필수 필드로 추가된 항목을 기본값으로 채워 서버 에러 방어
    migrated_from_v1: true 
  }),
  // v2 -> v3 마이그레이션 지속 추가 가능
};

export function useOfflineSyncQueue() {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingQueue, setPendingQueue] = useState<PendingAction[]>([]);
  const [isLeader, setIsLeader] = useState<boolean>(false);

  // 🚀 [Phase 9.0] Monotonic Clock Time-Drift Defense
  const [timeSync, setTimeSync] = useState<{ baseServerTime: number; basePerfTime: number } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsOnline(navigator.onLine);

    // BroadcastChannel for Leader Election
    const channel = new BroadcastChannel('offline_sync_channel');
    let leaderHeartbeat: NodeJS.Timeout;
    let electTimeout: NodeJS.Timeout;

    // Elect leader randomly if no heartbeat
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
        leaderHeartbeat = setTimeout(electLeader, 3000); // 3 sec timeout
      }
    };

    // Initial election
    leaderHeartbeat = setTimeout(electLeader, 1000);

    const syncServerTime = async () => {
      if (!navigator.onLine) return;
      try {
        // Next.js 서버 헤더를 이용해 안전하게 KST(UTC+9) 기준 기반 시간 추출 (DB Read 0)
        const res = await fetch(window.location.origin, { method: "HEAD", cache: "no-store" });
        const dateHeader = res.headers.get("date");
        if (dateHeader) {
          const sTime = new Date(dateHeader).getTime();
          setTimeSync({ baseServerTime: sTime, basePerfTime: performance.now() });
          
          // [Phase 9.0 보완] 앱 오프라인 재부팅 시 콜드 스타트용 백업
          localStorage.setItem("lastKnownServerTime", sTime.toString());
        }
      } catch (e) {
        console.warn("Time sync fetch failed:", e);
      }
    };

    // 앱 구동 시(새로고침 포함) Re-base
    syncServerTime();

    const handleOnline = () => {
      setIsOnline(true);
      toast.success("🌐 네트워크가 복구되었습니다.");
      syncServerTime();
      if (isLeader) {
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
            // [Phase 10.0 - 6. Ghosting Cleanup] 5초 지난 플러시 완료 항목은 큐에서 쳐내기
            const now = Date.now();
            const cleaned = (savedQueue as any[]).filter(q => !q._flushedAt || (now - q._flushedAt < 5000));
            setPendingQueue(cleaned);
          }
        } catch (e) {
          console.error("오프라인 큐 로드 에러", e);
        }
      };
      
      loadQueue();

      // 🚀 [Phase 10.0 - 3. iOS Safari Fallback] 탭 종료/백그라운드 진입 방어
      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible' && navigator.onLine) {
           if (isLeader) flushQueue();
        }
      };
      window.addEventListener('visibilitychange', handleVisibilityChange);
      window.addEventListener('pagehide', () => {
         // 동기적으로 저장 시도 (Fallback)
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
  }, [isLeader]);

  // [Phase 7.0 & 8.0] 콜드 스타트 및 네트워크 플루크 방어 백그라운드 리트라이
  useEffect(() => {
    if (!isLeader || !isOnline) return;

    // 콜드 스타트 즉시 플러시
    if (pendingQueue.length > 0) {
      flushQueue();
    }

    // 30초 주기 백그라운드 심폐소생술 (Heartbeat Retry)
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
    // 🚀 [Phase 10.0 - 7. Web Locks] 다중 탭 동시 큐 진입 방어
    if (typeof window !== "undefined" && navigator.locks) {
      await navigator.locks.request('cobil_offline_sync_lock', async () => {
        await processEnqueue(action);
      });
    } else {
      await processEnqueue(action);
    }
  };

  const processEnqueue = async (action: Omit<PendingAction, "id" | "timestamp">) => {
    // 🚀 [Phase 10.0 - 2. Quota & Base64 방어]
    if (!navigator.onLine) {
      const payloadStr = JSON.stringify(action.data);
      if (payloadStr.length > 1024 * 1024) { // 1MB 초과 시 차단
        toast.error("🚨 오프라인 상태에서는 사진 등 대용량 파일을 첨부할 수 없습니다.");
        return;
      }
    }

    // 🚀 [Phase 9.0] 스마트폰 시간 조작 방어용 단조시계 적용
    let secureTimestamp = Date.now();
    if (timeSync) {
      secureTimestamp = timeSync.baseServerTime + (performance.now() - timeSync.basePerfTime);
    } else {
      const lastKnown = localStorage.getItem("lastKnownServerTime");
      if (lastKnown && Date.now() < parseInt(lastKnown)) {
        toast.error("🚨 시스템 시간 조작 감지! 오프라인 기입이 차단되었습니다.");
        return;
      }
    }

    const item: PendingAction = {
      ...action,
      id: Math.random().toString(36).substring(2, 9),
      timestamp: secureTimestamp,
      app_schema_version: APP_SCHEMA_VERSION // 🚀 [Phase 11.0] 버전 각인
    };

    const updated = [...pendingQueue, item];
    
    try {
      if (typeof window !== "undefined") {
        await set("cobil_offline_sync_queue", updated);
        setPendingQueue(updated);
        window.dispatchEvent(new Event('offline_queue_updated'));
      }
      toast.info("📱 인터넷 미연결: 액션이 로컬 보관함에 안전하게 저장되었습니다.");
    } catch (e: any) {
      // 🚀 [Phase 10.0 - 2. 브라우저 용량 폭발 방어]
      if (e.name === "QuotaExceededError") {
        toast.error("🔥 기기 저장 공간이 가득 찼습니다! 온라인 상태에서 동기화해주세요.");
      } else {
        console.error("큐 저장 에러", e);
      }
    }
  };

  const moveToDLQ = async (action: PendingAction, reason: string) => {
    try {
      // 🚀 [Phase 9.0] System_DLQ 어드민 관제 데이터 전송
      if (typeof window !== 'undefined' && navigator.onLine) {
        await addDoc(collection(db, "System_DLQ"), {
          original_collection: action.collectionName,
          payload_data: action.data,
          error_message: reason,
          user_uid: auth.currentUser?.uid || null,
          company_code: action.companyCode || null,
          attempted_at: serverTimestamp()
        });
        
        // 🚀 [Phase 11.0 - 3. DLQ 실패 '침묵' 해소 (UX & Auto-Restore)]
        const uid = auth.currentUser?.uid || action.companyCode; // 사번이나 uid 기준
        if (uid) {
          await addDoc(collection(db, "Users", uid, "Notifications"), {
            type: "dlq_alert",
            title: "오프라인 전표 등록 실패",
            message: `권한 문제 또는 에러로 기안이 취소되었습니다. (${reason})`,
            payload_data: action.data, // 💡 [Phase 11.0] 원클릭 폼 복원(Auto-Restore)용 원본 보존
            collectionName: action.collectionName,
            status: "unread",
            created_at: serverTimestamp(),
            auto_restore_available: true
          });
        }
      }
    } catch (e) {
      console.error("전송 실패 보관함 이송 실패", e);
    }
  };

  const flushQueue = async () => {
    // 🚀 [Phase 10.0 - 7. Web Locks] 다중 탭 동시 플러시 방어
    if (typeof window !== "undefined" && navigator.locks) {
      await navigator.locks.request('cobil_offline_sync_lock', async () => {
        await processFlush();
      });
    } else {
      await processFlush();
    }
  };

  const processFlush = async () => {
    const queue: PendingAction[] | undefined = await get("cobil_offline_sync_queue");
    // Ghosting 된 애들은 뺄 수도 있지만 일단 놔둠
    if (!queue || queue.length === 0) return;

    // 🚀 [Phase 10.0 - 4. Auth Token Race Condition 방어]
    try {
      if (auth.currentUser) {
        await auth.currentUser.getIdToken(true);
      }
    } catch (e) {
      console.warn("토큰 갱신 대기 중 에러:", e);
      return; // 토큰이 없거나 만료되어 갱신 불가면 동기화 보류 (DLQ 버림 방지)
    }

    let successCount = 0;
    let failedQueue: any[] = [];
    let orphanedTempIds = new Set<string>();

    for (const action of queue) {
      // 🚀 [Phase 10.0 - 5. 고아 데이터 연쇄 붕괴 방어]
      // 만약 내 부모 트랜잭션이 에러나서 취소됐다면 나도 스킵하고 고아 리스트에 넣음
      let isOrphan = false;
      for (const orphanedId of Array.from(orphanedTempIds)) {
        if (action.docId === orphanedId || Object.values(action.data || {}).includes(orphanedId)) {
          isOrphan = true;
          break;
        }
      }
      if (isOrphan) {
        await moveToDLQ(action, "Orphaned: Parent transaction failed");
        continue;
      }

      // 이미 플러시된 (Ghosting) 데이터는 그냥 통과 (다시 전송 X)
      if ((action as any)._flushedAt) {
        failedQueue.push(action);
        continue;
      }

      // 🚀 [Phase 11.0 - 1. 스키마 업데이트 충돌 방어 (Local Migration)]
      let migratedData = action.data;
      const v = action.app_schema_version || 1;
      if (v < APP_SCHEMA_VERSION) {
        for (let curr = v; curr < APP_SCHEMA_VERSION; curr++) {
          if (schemaMigrations[curr]) {
             migratedData = schemaMigrations[curr](migratedData);
          }
        }
      }

      try {
        let ref;
        if (action.collectionName.startsWith('Users/')) {
           ref = doc(db, action.collectionName, action.docId!);
        } else {
           ref = action.docId ? doc(db, "Companies", action.companyCode!, action.collectionName, action.docId) : collection(db, "Companies", action.companyCode!, action.collectionName);
        }

        // Server-Wins Conflict Resolution Check
        if (action.docId && action.type !== "CREATE") {
          const snap = await getDoc(ref as any);
          if (snap.exists()) {
            const serverData = snap.data() as any;
            let serverTs = 0;
            if (serverData.updatedAt?.toMillis) serverTs = serverData.updatedAt.toMillis();
            else if (typeof serverData.updatedAt === 'string') serverTs = new Date(serverData.updatedAt).getTime();
            else if (serverData.created_at?.toMillis) serverTs = serverData.created_at.toMillis();
            else if (typeof serverData.created_at === 'string') serverTs = new Date(serverData.created_at).getTime();

            const SAFE_MARGIN_MS = 1000;
            if (serverTs > (action.timestamp + SAFE_MARGIN_MS)) {
              await moveToDLQ(action, "Server-Wins: Server has newer data.");
              toast.error("⛔ [오류] 서버 최신 버전과 충돌하여 동기화를 스킵하고 전송 실패 보관함으로 이송합니다.");
              continue;
            }
          }
        }

        if (action.type === "CREATE") {
          // 🚀 [Phase 10.0 - 1. Idempotency 멱등성 보장]
          // addDoc 대신 action.id를 그대로 doc ID로 사용하여 덮어쓰기 (중복 생성 원천 차단)
          const targetId = `offline_tx_${action.id}`;
          const newDocRef = doc(ref as any, targetId);
          await setDoc(newDocRef, {
            ...migratedData, // 💡 마이그레이션이 적용된 최신 규격 데이터 사용
            offline_tx_id: targetId,
            created_at: serverTimestamp(),
            synced_at: new Date().toISOString()
          });
          
          // 🚀 [Phase 9.0] Temp-ID ➔ 실제 서버 ID 실시간 매핑 (Reconciliation)
          const realId = newDocRef.id;
          const tempId = `temp_${action.id}`;
          
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent('offline_sync_resolved', {
              detail: { tempId, realId }
            }));
          }
          
          // 큐 연쇄 치환(Swap)
          for (const qItem of queue) {
             if (qItem.docId === tempId) {
                 qItem.docId = realId;
             }
             // 하위 데이터 관계형 FK 참조 방어
             for (const key in qItem.data) {
                 if (qItem.data[key] === tempId) {
                     qItem.data[key] = realId;
                 }
             }
          }
        } else if (action.type === "UPDATE" && action.docId) {
          await updateDoc(ref as any, {
            ...migratedData,
            updatedAt: serverTimestamp()
          });
        } else if (action.type === "SET" && action.docId) {
          await setDoc(ref as any, {
            ...migratedData,
            updatedAt: serverTimestamp()
          }, { merge: true });
        }
        
        successCount++;
        // 🚀 [Phase 10.0 - 6. Stale Data Ghosting] 큐에서 즉시 삭제하지 않고 마킹
        failedQueue.push({ ...action, _flushedAt: Date.now() });
        
      } catch (e: any) {
        console.error("동기화 실패 전표:", action, e);
        
        // [Phase 8.0] 독성 큐(Poison Pill) 영구 에러 원천 차단
        const permanentErrors = ['permission-denied', 'not-found', 'invalid-argument', 'unauthenticated'];
        if (e && e.code && permanentErrors.includes(e.code)) {
          await moveToDLQ(action, `Permanent Error (${e.code}): ${e.message}`);
          toast.error(`⛔ 영구적 오류(${e.code}) 발생. 큐 전체 병목 방지를 위해 전송 실패 보관함으로 이송합니다.`);
          
          // 🚀 [Phase 10.0 - 5. 연쇄 붕괴] 실패한 부모의 ID를 기록하여 자식들도 같이 취소
          orphanedTempIds.add(`temp_${action.id}`);
          if (action.docId) orphanedTempIds.add(action.docId);
          
        } else {
          // If it failed due to a network error, keep it in the queue.
          failedQueue.push(action);
        }
      }
    }

    if (successCount > 0) {
      toast.success(`✅ 오프라인 전표 ${successCount}건이 Firestore에 안전하게 자동 병합되었습니다.`);
      
      // 🚀 [Phase 12.0] 성공 안심 알림 (PWA Local Push) - 비용 0원, 백그라운드 노출
      if (typeof window !== "undefined" && 'Notification' in window && Notification.permission === 'granted') {
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.ready.then((swRegistration) => {
            swRegistration.showNotification("✅ 오프라인 동기화 완료", {
              body: `${successCount}건의 업무가 서버로 안전하게 전송되었습니다.`,
              icon: "/icon-192x192.png",
              badge: "/icon-192x192.png", // 배지용 단색 아이콘 권장
              tag: "cobil-offline-sync", // 알림 폭탄 방어: 기존 알림 덮어쓰기
              renotify: true,
              data: { url: "/" } // 알림 클릭 시 라우팅될 주소
            } as any);
          }).catch(err => console.error("SW 알림 실패:", err));
        }
      }
    }

    setPendingQueue(failedQueue);
    await set("cobil_offline_sync_queue", failedQueue);
    
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event('offline_queue_updated'));
    }
  };

  return {
    isOnline,
    pendingQueue,
    pendingQueueCount: pendingQueue.length,
    enqueueAction,
    flushQueue
  };
}
