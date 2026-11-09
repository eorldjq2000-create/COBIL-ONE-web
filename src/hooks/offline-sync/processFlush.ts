import { toast } from "sonner";
import type { PendingAction } from "./types";
import { moveToDLQ } from "./moveToDLQ";
import { applySchemaMigrations, executeV2Flush, resolveResourceMapping } from "./flushHelpers";
import { classifyQueuedAction, retryDecision, remapTempIds } from "./flushClassify.logic";
import { loadQueueForScope, saveQueueForScope } from "./queueStore";
import { isActionInScope, isLegacyOrUnverifiedAction } from "./sessionScope";
import { processActionFiles } from "./fileUpload";
import { getAccessToken } from "@/lib/v2/auth";

export const processFlush = async (
  setPendingQueue: (q: PendingAction[]) => void,
  currentScope?: { authUserId?: string | null; companyId?: string | null }
) => {
  const authUserId = currentScope?.authUserId ?? null;
  const companyId = currentScope?.companyId ?? null;

  // 🚀 [W4 X-S] 인증 확인: 토큰이 없거나 조회 실패 시 네트워크 호출 0
  const token = await getAccessToken().catch(() => "");
  if (!token) return;

  const queue = await loadQueueForScope(authUserId, companyId);
  if (!queue || queue.length === 0) return;

  let successCount = 0;
  const failedQueue: PendingAction[] = [];
  const orphanedTempIds = new Set<string>();
  const now = Date.now();

  for (const action of queue) {
    // 🚀 [W4 X-S] 레거시/미검증 또는 UUID 없는 항목은 격리하고 네트워크 요청 0
    if (isLegacyOrUnverifiedAction(action)) {
      action.requiresManualReview = true;
      failedQueue.push(action);
      continue;
    }

    // 🚀 [W4 X-S] 계정/회사 스코프 불일치 항목 격리 보존
    if (authUserId && companyId && !isActionInScope(action, { authUserId, companyId })) {
      failedQueue.push(action);
      continue;
    }

    const classification = classifyQueuedAction(
      action.conflict ? { ...action, requiresManualReview: true } : action,
      now,
      orphanedTempIds
    );
    if (classification === "EXPIRED_REVIEW" || classification === "MANUAL_REVIEW" || classification === "ALREADY_FLUSHED") {
      if (classification === "EXPIRED_REVIEW") action.requiresManualReview = true;
      failedQueue.push(action);
      continue;
    }
    if (classification === "ORPHAN") {
      await moveToDLQ(action, "Orphaned: Parent transaction failed");
      continue;
    }

    const mapping = resolveResourceMapping(action);
    if (!mapping) {
      await moveToDLQ(action, `UNSUPPORTED_RESOURCE: ${action.collectionName}`);
      orphanedTempIds.add(`temp_${action.id}`);
      if (action.docId) orphanedTempIds.add(action.docId);
      continue;
    }

    const isUpdate = action.type === "UPDATE" || (action.type === "SET" && Boolean(action.docId));
    const rowVersion = action.row_version ?? action.data?.row_version;
    if (isUpdate && (rowVersion === undefined || rowVersion === null || !action.docId)) {
      await moveToDLQ(action, "MISSING_ROW_VERSION: Update requires row_version");
      orphanedTempIds.add(`temp_${action.id}`);
      if (action.docId) orphanedTempIds.add(action.docId);
      continue;
    }
    if (isUpdate && (!mapping.updateFields || mapping.updateFields.length === 0)) {
      await moveToDLQ(action, `RESOURCE_NOT_UPDATABLE: ${mapping.resource}`);
      orphanedTempIds.add(`temp_${action.id}`);
      if (action.docId) orphanedTempIds.add(action.docId);
      continue;
    }

    const migratedData = applySchemaMigrations(action);

    try {
      // 🚀 [W4 X-S] 첨부 파일 단계별 멱등 업로드 (실패 시 본문 DML 차단)
      const fileResult = await processActionFiles(action, action.companyId);
      if (!fileResult.allCompleted) {
        failedQueue.push(action);
        continue;
      }
      for (const [keyPath, fileId] of Object.entries(fileResult.fileMap)) {
        migratedData[keyPath] = fileId;
      }

      const realId = await executeV2Flush(action, migratedData);
      const tempId = `temp_${action.id}`;

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("offline_sync_resolved", { detail: { tempId, realId } }));
      }

      remapTempIds(queue, tempId, realId);
      successCount++;
      failedQueue.push({ ...action, _flushedAt: Date.now() });
    } catch (e: any) {
      if (
        e?.status === 409 ||
        e?.code === "CONFLICT" ||
        e?.code === "VERSION_CONFLICT" ||
        String(e?.message).includes("409") ||
        String(e?.message).includes("CONFLICT") ||
        String(e?.message).includes("VERSION_CONFLICT")
      ) {
        action.conflict = true;
        action.conflictError = `충돌(409): ${e?.message || "버전 불일치"}`;
        failedQueue.push(action);
        toast.error(`⚠️ 서버 데이터 충돌(409): 버전 불일치 또는 충돌이 발생하여 자동 덮어쓰기를 중단했습니다.`);
        continue;
      }
      if (e?.status === 401 || e?.code === "AUTH_REQUIRED") {
        failedQueue.push(action);
        break; // 인증 갱신 대기
      }
      if (["UNSUPPORTED_RESOURCE", "MISSING_ROW_VERSION", "RESOURCE_NOT_UPDATABLE", "MISSING_RESPONSE_ID"].includes(e?.code)) {
        await moveToDLQ(action, e.message);
        orphanedTempIds.add(`temp_${action.id}`);
        if (action.docId) orphanedTempIds.add(action.docId);
        continue;
      }
      const decision = retryDecision(action, e?.code);
      if (decision.kind === "DLQ_PERMANENT") {
        await moveToDLQ(action, `Permanent Error (${e.code}): ${e.message}`);
        toast.error(`⛔ 영구적 오류(${e.code}) 발생. 큐 전체 병목 방지를 위해 전송 실패 보관함으로 이송합니다.`);
        orphanedTempIds.add(`temp_${action.id}`);
        if (action.docId) orphanedTempIds.add(action.docId);
      } else if (decision.kind === "DLQ_MAX_RETRIES") {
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
  }

  setPendingQueue(failedQueue);
  await saveQueueForScope(authUserId, companyId, failedQueue);

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("offline_queue_updated"));
  }
};
