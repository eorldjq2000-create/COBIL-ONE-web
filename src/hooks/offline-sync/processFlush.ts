import { toast } from "sonner";
import { get, set } from "idb-keyval";
import { PendingAction } from "./types";
import { moveToDLQ } from "./moveToDLQ";
import {
  applySchemaMigrations,
  uploadOfflineFiles,
  executeV2Flush,
  resolveResourceMapping,
} from "./flushHelpers";
import {
  classifyQueuedAction,
  retryDecision,
  remapTempIds,
} from "./flushClassify.logic";

export const processFlush = async (
  setPendingQueue: (q: PendingAction[]) => void
) => {
  const queue: PendingAction[] | undefined = await get("cobil_offline_sync_queue");
  if (!queue || queue.length === 0) return;

  let successCount = 0;
  let failedQueue: any[] = [];
  let orphanedTempIds = new Set<string>();

  const now = Date.now();

  for (let action of queue) {
    const classification = classifyQueuedAction(
      action.conflict ? { ...action, requiresManualReview: true } : action, now, orphanedTempIds
    );
    if (classification === 'EXPIRED_REVIEW') {
      if (!action.requiresManualReview) action.requiresManualReview = true;
      failedQueue.push(action);
      continue;
    }
    if (classification === 'MANUAL_REVIEW') {
      failedQueue.push(action);
      continue;
    }
    if (classification === 'ORPHAN') {
      await moveToDLQ(action, "Orphaned: Parent transaction failed");
      continue;
    }
    if (classification === 'ALREADY_FLUSHED') {
      failedQueue.push(action);
      continue;
    }

    // 🚀 [PGR9-K7] 1. 자원 매핑 허용 목록 검증: 표에 없는 컬렉션은 fetch 0회 즉시 DLQ
    const mapping = resolveResourceMapping(action);
    if (!mapping) {
      await moveToDLQ(action, `UNSUPPORTED_RESOURCE: No writable v2 resource mapping for collection: ${action.collectionName}`);
      orphanedTempIds.add(`temp_${action.id}`);
      if (action.docId) orphanedTempIds.add(action.docId);
      continue;
    }

    // 🚀 [PGR9-K7] 2. 수정은 row_version 필수: 없으면 GET 호출하지 않고 즉시 DLQ
    const isUpdate = action.type === 'UPDATE' || (action.type === 'SET' && Boolean(action.docId));
    const rowVersion = action.row_version ?? action.data?.row_version;
    if (isUpdate && (rowVersion === undefined || rowVersion === null || !action.docId)) {
      await moveToDLQ(action, `MISSING_ROW_VERSION: Update or Set with docId requires row_version in queue item`);
      orphanedTempIds.add(`temp_${action.id}`);
      if (action.docId) orphanedTempIds.add(action.docId);
      continue;
    }
    if (isUpdate && (!mapping.updateFields || mapping.updateFields.length === 0)) {
      await moveToDLQ(action, `RESOURCE_NOT_UPDATABLE: Resource ${mapping.resource} does not support updates`);
      orphanedTempIds.add(`temp_${action.id}`);
      if (action.docId) orphanedTempIds.add(action.docId);
      continue;
    }

    const migratedData = applySchemaMigrations(action);

    try {
      const uploadedUrls = await uploadOfflineFiles(action, migratedData).catch(() => []);
      const realId = await executeV2Flush(action, migratedData, uploadedUrls);
      const tempId = `temp_${action.id}`;

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent('offline_sync_resolved', { detail: { tempId, realId } }));
      }

      remapTempIds(queue, tempId, realId);
      successCount++;
      failedQueue.push({ ...action, _flushedAt: Date.now() });

    } catch (e: any) {
      console.error("동기화 실패 전표:", action, e);

      // 🚀 [PGR9-K7] 409(row_version 불일치 등 충돌) 감지 및 큐 보존 (자동 덮어쓰기 금지)
      if (
        e?.status === 409 ||
        e?.code === 'CONFLICT' ||
        e?.code === 'VERSION_CONFLICT' ||
        String(e?.message).includes('409') ||
        String(e?.message).includes('CONFLICT') ||
        String(e?.message).includes('VERSION_CONFLICT')
      ) {
        action.conflict = true;
        action.conflictError = `충돌(409): ${e?.message || '버전 불일치 또는 동일 키 충돌이 발생했습니다'}`;
        failedQueue.push(action);
        toast.error(`⚠️ 서버 데이터 충돌(409): 버전 불일치 또는 충돌이 발생하여 자동 덮어쓰기를 중단했습니다.`);
        continue;
      }

      if (['UNSUPPORTED_RESOURCE', 'MISSING_ROW_VERSION', 'RESOURCE_NOT_UPDATABLE', 'MISSING_RESPONSE_ID'].includes(e?.code)) {
        await moveToDLQ(action, e.message);
        orphanedTempIds.add(`temp_${action.id}`);
        if (action.docId) orphanedTempIds.add(action.docId);
        continue;
      }

      const decision = retryDecision(action, e?.code);
      if (decision.kind === 'DLQ_PERMANENT') {
        await moveToDLQ(action, `Permanent Error (${e.code}): ${e.message}`);
        toast.error(`⛔ 영구적 오류(${e.code}) 발생. 큐 전체 병목 방지를 위해 전송 실패 보관함으로 이송합니다.`);
        orphanedTempIds.add(`temp_${action.id}`);
        if (action.docId) orphanedTempIds.add(action.docId);
      } else if (decision.kind === 'DLQ_MAX_RETRIES') {
        await moveToDLQ(action, `Max Retries Exceeded (5 times): ${e.message || "Unknown error"}`);
        toast.error(`⚠️ 전표 전송이 5회 연속 실패하여 DLQ로 격리되었습니다. (Poison Message 방어)`);
        orphanedTempIds.add(`temp_${action.id}`);
        if (action.docId) orphanedTempIds.add(action.docId);
      } else {
        action.retryCount = decision.retryCount;
        failedQueue.push(action);
      }
    }
  }

  if (successCount > 0) {
    toast.success(`✅ 오프라인 전표 ${successCount}건이 서버에 안전하게 자동 병합되었습니다.`);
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
