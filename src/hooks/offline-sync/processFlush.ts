import { toast } from "sonner";
import { doc, setDoc, updateDoc, collection, serverTimestamp } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";
import { get, set } from "idb-keyval";
import { PendingAction } from "./types";
import { moveToDLQ } from "./moveToDLQ";
import { applySchemaMigrations, checkServerWinsConflict, uploadOfflineFiles, executeCreateSync } from "./flushHelpers";

export const processFlush = async (
  setPendingQueue: (q: PendingAction[]) => void
) => {
  const queue: PendingAction[] | undefined = await get("cobil_offline_sync_queue");
  if (!queue || queue.length === 0) return;

  try {
    if (auth.currentUser) {
      await auth.currentUser.getIdToken(true);
    }
  } catch (e) {
    console.warn("토큰 갱신 대기 중 에러:", e);
    return;
  }

  let successCount = 0;
  let failedQueue: any[] = [];
  let orphanedTempIds = new Set<string>();

  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const now = Date.now();

  for (let action of queue) {
    if (action.timestamp && now - action.timestamp > SEVEN_DAYS_MS) {
      if (!action.requiresManualReview) action.requiresManualReview = true;
      failedQueue.push(action);
      continue;
    }

    if (action.requiresManualReview) {
      failedQueue.push(action);
      continue;
    }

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

    if ((action as any)._flushedAt) {
      failedQueue.push(action);
      continue;
    }

    const migratedData = applySchemaMigrations(action);

    try {
      let ref;
      if (action.collectionName.startsWith('Users/')) {
         ref = doc(db, action.collectionName, action.docId!);
      } else {
         ref = action.docId ? doc(db, "Companies", action.company_code!, action.collectionName, action.docId) : collection(db, "Companies", action.company_code!, action.collectionName);
      }

      if (await checkServerWinsConflict(ref, action)) continue;

      if (action.type === "CREATE") {
        const uploadedUrls = await uploadOfflineFiles(action, migratedData);
        const realId = await executeCreateSync(action, migratedData, uploadedUrls, auth.currentUser);
        const tempId = `temp_${action.id}`;
        
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent('offline_sync_resolved', { detail: { tempId, realId } }));
        }
        
        for (const qItem of queue) {
           if (qItem.docId === tempId) qItem.docId = realId;
           for (const key in qItem.data) {
               if (qItem.data[key] === tempId) qItem.data[key] = realId;
           }
        }
      } else if (action.type === "UPDATE" && action.docId) {
        await updateDoc(ref as any, { ...migratedData, updated_at: serverTimestamp() });
      } else if (action.type === "SET" && action.docId) {
        await setDoc(ref as any, { ...migratedData, updated_at: serverTimestamp() }, { merge: true });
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
