import { get, set } from "idb-keyval";
import type { PendingAction } from "./types";
import { normalizeUuid, isLegacyOrUnverifiedAction } from "./sessionScope";

export function getQueueStorageKey(
  authUserId?: string | null,
  companyId?: string | null
): string {
  const u = normalizeUuid(authUserId);
  const c = normalizeUuid(companyId);
  if (u && c) {
    return `cobil_offline_sync_queue_${u}_${c}`;
  }
  return "cobil_offline_sync_queue_unscoped";
}

export function getBroadcastChannelName(
  authUserId?: string | null,
  companyId?: string | null
): string {
  const u = normalizeUuid(authUserId);
  const c = normalizeUuid(companyId);
  if (u && c) {
    return `offline_sync_channel_${u}_${c}`;
  }
  return "offline_sync_channel_unscoped";
}

export function getLockName(
  authUserId?: string | null,
  companyId?: string | null
): string {
  const u = normalizeUuid(authUserId);
  const c = normalizeUuid(companyId);
  if (u && c) {
    return `cobil_offline_sync_lock_${u}_${c}`;
  }
  return "cobil_offline_sync_lock_unscoped";
}

/**
 * 스코프에 맞는 오프라인 큐를 안전하게 불러온다.
 * 과거 레거시 단일 키에 남은 미분류 데이터는 requiresManualReview로 격리 보존한다.
 */
export async function loadQueueForScope(
  authUserId?: string | null,
  companyId?: string | null
): Promise<PendingAction[]> {
  const storageKey = getQueueStorageKey(authUserId, companyId);
  const currentQueue = (await get(storageKey)) as PendingAction[] | undefined;

  let items = Array.isArray(currentQueue) ? [...currentQueue] : [];

  // 레거시 단일 키 검사 (cobil_offline_sync_queue)
  const legacyQueue = (await get("cobil_offline_sync_queue")) as
    | PendingAction[]
    | undefined;
  if (Array.isArray(legacyQueue) && legacyQueue.length > 0) {
    let legacyChanged = false;
    const remainingLegacy: PendingAction[] = [];

    for (const legacyItem of legacyQueue) {
      if (isLegacyOrUnverifiedAction(legacyItem)) {
        // 소유자를 증명할 수 없으므로 수동 검토로 격리
        legacyItem.requiresManualReview = true;
        remainingLegacy.push(legacyItem);
      } else if (
        normalizeUuid(legacyItem.authUserId) === normalizeUuid(authUserId) &&
        normalizeUuid(legacyItem.companyId) === normalizeUuid(companyId)
      ) {
        // 현재 세션 스코프와 완전히 일치하면 해당 스코프로 이전
        items.push(legacyItem);
        legacyChanged = true;
      } else {
        remainingLegacy.push(legacyItem);
      }
    }

    if (legacyChanged) {
      await set("cobil_offline_sync_queue", remainingLegacy);
      await set(storageKey, items);
    }
  }

  const now = Date.now();
  // 5초 이내에 완료된 항목을 제외한 최신 큐 유지
  return items.filter((q) => !q._flushedAt || now - q._flushedAt < 5000);
}

export async function saveQueueForScope(
  authUserId: string | null,
  companyId: string | null,
  queue: PendingAction[]
): Promise<void> {
  const storageKey = getQueueStorageKey(authUserId, companyId);
  await set(storageKey, queue);
}

export async function withQueueLock<T>(
  authUserId: string | null,
  companyId: string | null,
  fn: () => Promise<T>
): Promise<T> {
  if (typeof window !== "undefined" && navigator.locks) {
    const lockName = getLockName(authUserId, companyId);
    return await navigator.locks.request(lockName, async () => {
      return await fn();
    });
  }
  return await fn();
}
