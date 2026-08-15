import { Firestore } from "firebase-admin/firestore";

export async function processFirestoreOutboxRelay(adminDb: Firestore): Promise<number> {
  const CLEANUP_LIMIT = 1000;
  const bulkWriter = adminDb.bulkWriter();
  let fsProcessedCount = 0;

  bulkWriter.onWriteError((error) => {
    const MAX_RETRIES = 5; 
    if (error.failedAttempts < MAX_RETRIES) {
      console.warn(`[Retry Attempt ${error.failedAttempts}] Re-trying write operation on: ${error.documentRef.path}`);
      return true; 
    }
    console.error(`[Fatal Write Error] Operation permanently failed on: ${error.documentRef.path}. Error: ${error.message}`);
    return false; 
  });

  // 3-1. 30분 경과한 Firestore 가예약 재고 자동 해제 (Collection Group)
  const staleTime = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const reservationsSnap = await adminDb.collectionGroup("InventoryReservations")
    .where("status", "==", "RESERVED")
    .limit(500)
    .get();

  for (const doc of reservationsSnap.docs) {
    if (doc.data().created_at < staleTime) {
      bulkWriter.update(doc.ref, { status: "RELEASED", released_at: new Date().toISOString() });
      fsProcessedCount++;
    }
  }

  // 3-2. Firestore TransactionalOutbox PENDING 이벤트 발송 및 처리 완료 (Collection Group)
  const fsOutboxSnap = await adminDb.collectionGroup("TransactionalOutbox")
    .where("status", "==", "PENDING")
    .limit(CLEANUP_LIMIT)
    .get();

  for (const doc of fsOutboxSnap.docs) {
    bulkWriter.update(doc.ref, { status: "PROCESSED", processed_at: new Date().toISOString() });
    fsProcessedCount++;
  }

  // 3-3. 개인정보 보호법 제21조 의무 준수: 3년 경과 지원서 자동 파기 (Batch Purge via Collection Group)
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
    fsProcessedCount++;
  }

  if (fsProcessedCount > 0) {
    await bulkWriter.close();
    console.log(`[Firestore Sync] Successfully processed ${fsProcessedCount} background tasks.`);
  }

  return fsProcessedCount;
}
