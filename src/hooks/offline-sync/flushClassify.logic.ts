import { PendingAction, APP_SCHEMA_VERSION, schemaMigrations } from "./types";

export function applySchemaMigrations(action: PendingAction): any {
  let migratedData = action.data;
  const v = action.app_schema_version || 1;
  if (v < APP_SCHEMA_VERSION) {
    for (let curr = v; curr < APP_SCHEMA_VERSION; curr++) {
      if (schemaMigrations[curr]) {
        migratedData = schemaMigrations[curr](migratedData);
      }
    }
  }
  return migratedData;
}

export function resolveServerTs(serverData: any): number {
  if (!serverData || typeof serverData !== "object") return 0;
  let serverTs = 0;
  /* eslint-disable no-restricted-syntax -- legacy schema fallback check (updatedAt vs updated_at) */
  if (typeof serverData.updatedAt?.toMillis === "function") {
    serverTs = serverData.updatedAt.toMillis();
  } else if (typeof serverData.updatedAt === "string") {
    serverTs = new Date(serverData.updatedAt).getTime();
  } else if (typeof serverData.updated_at?.toMillis === "function") {
    serverTs = serverData.updated_at.toMillis();
  } else if (typeof serverData.updated_at === "string") {
    serverTs = new Date(serverData.updated_at).getTime();
  } else if (typeof serverData.created_at?.toMillis === "function") {
    serverTs = serverData.created_at.toMillis();
  } else if (typeof serverData.created_at === "string") {
    serverTs = new Date(serverData.created_at).getTime();
  }
  /* eslint-enable no-restricted-syntax */
  return Number.isNaN(serverTs) ? 0 : serverTs;
}

export function isServerNewer(serverTs: number, actionTs: number, marginMs = 1000): boolean {
  const normalizedServerTs = Number.isNaN(serverTs) ? 0 : serverTs;
  return normalizedServerTs > actionTs + marginMs;
}

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function classifyQueuedAction(
  action: PendingAction,
  now: number,
  orphanedIds: Set<string>
): "EXPIRED_REVIEW" | "MANUAL_REVIEW" | "ORPHAN" | "ALREADY_FLUSHED" | "SEND" {
  if (action.timestamp && now - action.timestamp > SEVEN_DAYS_MS) {
    return "EXPIRED_REVIEW";
  }

  if (action.requiresManualReview) {
    return "MANUAL_REVIEW";
  }

  let isOrphan = false;
  for (const orphanedId of Array.from(orphanedIds)) {
    if (action.docId === orphanedId || Object.values(action.data || {}).includes(orphanedId)) {
      isOrphan = true;
      break;
    }
  }
  if (isOrphan) {
    return "ORPHAN";
  }

  if (action._flushedAt) {
    return "ALREADY_FLUSHED";
  }

  return "SEND";
}

const PERMANENT_ERRORS = ["permission-denied", "not-found", "invalid-argument", "unauthenticated"];

export function retryDecision(
  action: PendingAction,
  errCode?: string
): { kind: "DLQ_PERMANENT" | "DLQ_MAX_RETRIES" | "RETRY"; retryCount: number } {
  if (errCode && PERMANENT_ERRORS.includes(errCode)) {
    return {
      kind: "DLQ_PERMANENT",
      retryCount: action.retryCount || 0,
    };
  }

  const currentRetries = (action.retryCount || 0) + 1;
  if (currentRetries >= 5) {
    return {
      kind: "DLQ_MAX_RETRIES",
      retryCount: currentRetries,
    };
  }

  return {
    kind: "RETRY",
    retryCount: currentRetries,
  };
}

export function remapTempIds(queue: PendingAction[], tempId: string, realId: string): void {
  for (const qItem of queue) {
    if (qItem.docId === tempId) qItem.docId = realId;
    if (qItem.data && typeof qItem.data === "object") {
      for (const key in qItem.data) {
        if (qItem.data[key] === tempId) qItem.data[key] = realId;
      }
    }
  }
}
