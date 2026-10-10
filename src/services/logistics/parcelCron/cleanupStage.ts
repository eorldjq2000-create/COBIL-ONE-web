import type { StageContext, StageResult } from './stageTypes';
import { checkParcelBacklog, type ParcelBacklogDeps } from './parcelBacklog';

const BATCH_LIMIT = 100;

export interface CleanupStageDeps {
  backlogDeps?: ParcelBacklogDeps;
}

export async function runCleanupStage(
  ctx: StageContext,
  deps?: CleanupStageDeps
): Promise<StageResult> {
  let purgedCount = 0;
  let deletedCount = 0;

  // ⓐ 수령인 개인정보 정리 (D25)
  const purgeSnap = await ctx.db
    .collectionGroup('WaybillIssues')
    .where('recipient_purge_at', '<=', ctx.nowMs)
    .limit(BATCH_LIMIT)
    .get();

  const purgeDocs = purgeSnap && purgeSnap.docs ? purgeSnap.docs : [];
  if (purgeDocs.length > 0) {
    const batch = ctx.db.batch();
    for (const doc of purgeDocs) {
      batch.update(doc.ref, {
        recipient: null,
        recipient_purge_at: null,
      });
    }
    await batch.commit();
    purgedCount = purgeDocs.length;
  }

  // ⓑ 만료된 멱등·사용량 기록 삭제 (100건 한도, number와 Date 두 쿼리)
  const snapNum = await ctx.db
    .collectionGroup('System_Idempotency_Logs')
    .where('expires_at', '<=', ctx.nowMs)
    .limit(BATCH_LIMIT)
    .get();

  const numDocs = snapNum && snapNum.docs ? snapNum.docs : [];
  const remainingLimit = BATCH_LIMIT - numDocs.length;
  let dateDocs: any[] = [];

  if (remainingLimit > 0) {
    const snapDate = await ctx.db
      .collectionGroup('System_Idempotency_Logs')
      .where('expires_at', '<=', new Date(ctx.nowMs))
      .limit(remainingLimit)
      .get();
    dateDocs = snapDate && snapDate.docs ? snapDate.docs : [];
  }

  const allDeleteDocs = [...numDocs, ...dateDocs];
  if (allDeleteDocs.length > 0) {
    const batch = ctx.db.batch();
    for (const doc of allDeleteDocs) {
      batch.delete(doc.ref);
    }
    await batch.commit();
    deletedCount = allDeleteDocs.length;
  }

  // ⓒ 적체 점검 (남은 예산 안에서)
  const remainingMs = ctx.deadlineMs - Date.now();
  if (remainingMs > 500) {
    await checkParcelBacklog(ctx.db, ctx.nowMs, deps?.backlogDeps);
  }

  return {
    stage: 'cleanup',
    ok: true,
    processed: purgedCount + deletedCount,
    skipped: 0,
  };
}
