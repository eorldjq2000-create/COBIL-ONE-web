import { Firestore } from "firebase-admin/firestore";

export type StageResult =
  | { stage: string; ok: true; count: number }
  | { stage: string; ok: false; code: number | string };

const CLEANUP_LIMIT = 1000;

async function releaseStaleReservations(
  adminDb: Firestore,
  bulkWriter: ReturnType<Firestore["bulkWriter"]>
): Promise<number> {
  let count = 0;
  const staleTime = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const reservationsSnap = await adminDb.collectionGroup("InventoryReservations")
    .where("status", "==", "RESERVED")
    .limit(500)
    .get();

  for (const doc of reservationsSnap.docs) {
    if (doc.data().created_at < staleTime) {
      bulkWriter.update(doc.ref, { status: "RELEASED", released_at: new Date().toISOString() });
      count++;
    }
  }
  return count;
}

async function processTransactionalOutbox(
  adminDb: Firestore,
  bulkWriter: ReturnType<Firestore["bulkWriter"]>
): Promise<number> {
  let count = 0;
  const fsOutboxSnap = await adminDb.collectionGroup("TransactionalOutbox")
    .where("status", "==", "PENDING")
    .limit(CLEANUP_LIMIT)
    .get();

  for (const doc of fsOutboxSnap.docs) {
    bulkWriter.update(doc.ref, { status: "PROCESSED", processed_at: new Date().toISOString() });
    count++;
  }
  return count;
}

async function purgeExpiredApplications(
  adminDb: Firestore,
  bulkWriter: ReturnType<Firestore["bulkWriter"]>
): Promise<number> {
  let count = 0;
  const threeYearsAgo = new Date(Date.now() - 3 * 365 * 24 * 60 * 60 * 1000).toISOString();
  const expiredAppsSnap = await adminDb.collectionGroup("Applications")
    .where("created_at", "<", threeYearsAgo)
    .limit(CLEANUP_LIMIT)
    .get();

  for (const doc of expiredAppsSnap.docs) {
    bulkWriter.delete(doc.ref);

    const companyRef = doc.ref.parent.parent;
    if (companyRef) {
      const logRef = companyRef.collection("AccessLogs").doc();
      bulkWriter.set(logRef, {
        event: "APPLICATION_PURGE_AUTO_CRON",
        target_application_id: doc.id,
        operator_id: "SYSTEM_CRON",
        timestamp: new Date().toISOString(),
        retain_until: new Date(Date.now() + 2 * 365 * 24 * 60 * 60 * 1000).toISOString(),
        description: "개인정보 보호법 제21조 자동 파기 준수: 3년 경과 지원서 삭제 완료"
      });
    }
    count++;
  }
  return count;
}

function extractErrorCode(err: any): number | string {
  if (err && (typeof err.code === "number" || typeof err.code === "string")) {
    return err.code;
  }
  return "FAILED";
}

// stages: 호출자가 넘긴 배열에 단계별 결과를 채운다(반환은 기존대로 처리 건수).
export async function processFirestoreOutboxRelay(
  adminDb: Firestore,
  stages: StageResult[] = []
): Promise<number> {
  const bulkWriter = adminDb.bulkWriter();
  let totalProcessed = 0;

  bulkWriter.onWriteError((error) => {
    const MAX_RETRIES = 5;
    if (error.failedAttempts < MAX_RETRIES) {
      console.warn(`[Retry Attempt ${error.failedAttempts}] Re-trying write operation on: ${error.documentRef?.path}`);
      return true;
    }
    console.error(`[Fatal Write Error] Operation permanently failed on: ${error.documentRef?.path}`);
    return false;
  });

  // 1. 재고 예약 해제
  try {
    const count = await releaseStaleReservations(adminDb, bulkWriter);
    totalProcessed += count;
    stages.push({ stage: "inventory_reservations", ok: true, count });
  } catch (err: any) {
    stages.push({ stage: "inventory_reservations", ok: false, code: extractErrorCode(err) });
  }

  // 2. 아웃박스 정리
  try {
    const count = await processTransactionalOutbox(adminDb, bulkWriter);
    totalProcessed += count;
    stages.push({ stage: "transactional_outbox", ok: true, count });
  } catch (err: any) {
    stages.push({ stage: "transactional_outbox", ok: false, code: extractErrorCode(err) });
  }

  // 3. 지원서 파기
  try {
    const count = await purgeExpiredApplications(adminDb, bulkWriter);
    totalProcessed += count;
    stages.push({ stage: "applications_purge", ok: true, count });
  } catch (err: any) {
    stages.push({ stage: "applications_purge", ok: false, code: extractErrorCode(err) });
  }

  if (totalProcessed > 0) {
    await bulkWriter.close();
    console.log(`[Firestore Sync] Successfully processed ${totalProcessed} background tasks.`);
  }

  return totalProcessed;
}
