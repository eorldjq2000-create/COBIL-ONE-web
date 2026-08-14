import { toast } from "sonner";
import { doc, setDoc, updateDoc, collection, serverTimestamp, getDoc } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";
import { get, set } from "idb-keyval";
import { PendingAction, APP_SCHEMA_VERSION, schemaMigrations } from "./types";
import { moveToDLQ } from "./moveToDLQ";

export const processFlush = async (
  setPendingQueue: (q: PendingAction[]) => void
) => {
  const queue: PendingAction[] | undefined = await get("cobil_offline_sync_queue");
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

  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const now = Date.now();

  for (let action of queue) {
    // 🚀 7일 초과 항목 자동 재시도 중단 및 수동검토 플래그 세팅
    if (action.timestamp && now - action.timestamp > SEVEN_DAYS_MS) {
      if (!action.requiresManualReview) {
        action.requiresManualReview = true;
      }
      failedQueue.push(action);
      continue; // 자동 동기화 스킵
    }

    if (action.requiresManualReview) {
      failedQueue.push(action);
      continue; // 이미 수동검토 지정된 경우 자동 동기화 스킵
    }

    // 🚀 [Phase 10.0 - 5. 고아 데이터 연쇄 붕괴 방어]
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

    // 이미 플러시된 (Ghosting) 데이터는 그냥 통과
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
         ref = action.docId ? doc(db, "Companies", action.company_code!, action.collectionName, action.docId) : collection(db, "Companies", action.company_code!, action.collectionName);
      }

      // Server-Wins Conflict Resolution Check
      if (action.docId && action.type !== "CREATE") {
        const snap = await getDoc(ref as any);
        if (snap.exists()) {
          const serverData = snap.data() as any;
          let serverTs = 0;
          // eslint-disable-next-line no-restricted-syntax -- legacy schema fallback check (updatedAt vs updated_at)
          if (serverData.updatedAt?.toMillis) serverTs = serverData.updatedAt.toMillis();
          // eslint-disable-next-line no-restricted-syntax -- legacy schema fallback check (updatedAt vs updated_at)
          else if (typeof serverData.updatedAt === 'string') serverTs = new Date(serverData.updatedAt).getTime();
          else if (serverData.updated_at?.toMillis) serverTs = serverData.updated_at.toMillis();
          else if (typeof serverData.updated_at === 'string') serverTs = new Date(serverData.updated_at).getTime();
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
        let uploadedUrls: string[] = [];
        if (action.offline_files && action.offline_files.length > 0) {
          try {
            const { getStorage, ref: storageRef, uploadString, getDownloadURL } = await import('firebase/storage');
            const storage = getStorage();
            for (const fObj of action.offline_files) {
               const fileRef = storageRef(storage, `offline_uploads/${action.company_code}/${action.id}_${fObj.keyPath}`);
               await uploadString(fileRef, fObj.base64, 'data_url');
               const url = await getDownloadURL(fileRef);
               uploadedUrls.push(url);
               if (migratedData) migratedData[fObj.keyPath] = url;
            }
          } catch (storageErr) {
             console.error("Storage upload failed", storageErr);
             throw new Error('STORAGE_UPLOAD_FAILED');
          }
        }

        let newDocId = `offline_tx_${action.id}`;
        
        if (action.collectionName === 'JournalEntries') {
           const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
           const res = await fetch('/api/finance/journal-entries', {
             method: 'POST',
             headers: {
               'Content-Type': 'application/json',
               'Authorization': `Bearer ${token}`,
               'Idempotency-Key': action.id,
               'X-Offline-Sync': 'true'
             },
             body: JSON.stringify(migratedData)
           });
           const result = await res.json();
           if (!res.ok) throw new Error(result.error || 'REST API 큐 플러시 에러');
           newDocId = result.id || result.recordId || result.journalEntryId || newDocId;
        } else {
           const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
           const res = await fetch('/api/sync/universal', {
             method: 'POST',
             headers: {
               'Content-Type': 'application/json',
               'Authorization': `Bearer ${token}`,
               'Idempotency-Key': action.id,
               'X-Offline-Sync': 'true'
             },
             body: JSON.stringify({
               actionType: action.type,
               targetCollection: action.collectionName,
               docId: action.docId,
               data: migratedData,
               storageUrls: uploadedUrls
             })
           });
           const result = await res.json();
           if (!res.ok) throw new Error(result.error || 'Universal Sync API 에러');
           newDocId = result.id || newDocId;
        }
        
        const realId = newDocId;
        const tempId = `temp_${action.id}`;
        
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent('offline_sync_resolved', {
            detail: { tempId, realId }
          }));
        }
        
        for (const qItem of queue) {
           if (qItem.docId === tempId) {
               qItem.docId = realId;
           }
           for (const key in qItem.data) {
               if (qItem.data[key] === tempId) {
                   qItem.data[key] = realId;
               }
           }
        }
      } else if (action.type === "UPDATE" && action.docId) {
        await updateDoc(ref as any, {
          ...migratedData,
          updated_at: serverTimestamp()
        });
      } else if (action.type === "SET" && action.docId) {
        await setDoc(ref as any, {
          ...migratedData,
          updated_at: serverTimestamp()
        }, { merge: true });
      }
      
      successCount++;
      failedQueue.push({ ...action, _flushedAt: Date.now() });
      
    } catch (e: any) {
      console.error("동기화 실패 전표:", action, e);
      
      const permanentErrors = ['permission-denied', 'not-found', 'invalid-argument', 'unauthenticated'];
      if (e && e.code && permanentErrors.includes(e.code)) {
        await moveToDLQ(action, `Permanent Error (${e.code}): ${e.message}`);
        toast.error(`⛔ 영구적 오류(${e.code}) 발생. 큐 전체 병목 방지를 위해 전송 실패 보관함으로 이송합니다.`);
        
        orphanedTempIds.add(`temp_${action.id}`);
        if (action.docId) orphanedTempIds.add(action.docId);
        
      } else {
        // 🚀 [Phase 2] 오프라인 큐 DLQ 고도화 - 5회 이상 실패 시 격리
        const currentRetries = (action.retryCount || 0) + 1;
        
        if (currentRetries >= 5) {
           await moveToDLQ(action, `Max Retries Exceeded (5 times): ${e.message || "Unknown error"}`);
           toast.error(`⚠️ 전표 전송이 5회 연속 실패하여 DLQ로 격리되었습니다. (Poison Message 방어)`);
           
           orphanedTempIds.add(`temp_${action.id}`);
           if (action.docId) orphanedTempIds.add(action.docId);
        } else {
           action.retryCount = currentRetries;
           failedQueue.push(action);
        }
      }
    }
  }

  if (successCount > 0) {
    toast.success(`✅ 오프라인 전표 ${successCount}건이 Firestore에 안전하게 자동 병합되었습니다.`);
    
    if (typeof window !== "undefined" && 'Notification' in window && Notification.permission === 'granted') {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.ready.then((swRegistration) => {
          swRegistration.showNotification("✅ 오프라인 동기화 완료", {
            body: `${successCount}건의 업무가 서버로 안전하게 전송되었습니다.`,
            icon: "/icon-192x192.png",
            badge: "/icon-192x192.png",
            tag: "cobil-offline-sync",
            renotify: true,
            data: { url: "/" }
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
