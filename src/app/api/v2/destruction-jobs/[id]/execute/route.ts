import { defineRoute } from '@/server/http/defineRoute';
import { reserveDestructionItems } from '@/server/destruction/w4/reserve';
import { executeDestructionWorker } from '@/server/destruction/w4/worker';
import { finalizeDestructionJob } from '@/server/destruction/w4/finalize';

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'destruction_job',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, branchId, params } = ctx;
    const jobId = params.id;

    // 1. 잠금 및 대상 예약 (PURGE_PENDING 전이, 법적 보류 재확인)
    const { targets, blockedCount } = await reserveDestructionItems(
      client,
      companyId,
      jobId
    );

    // 2. 실제 저장소 객체 삭제 및 부재 검증 실행기 구동
    const workerResult = await executeDestructionWorker(client, targets, blockedCount);

    // 3. 최종 상태 전이 (미삭제/보류 잔여 시 COMPLETED 불가, 전건 성공 시 DC 증명서 발급)
    const finalized = await finalizeDestructionJob(
      client,
      companyId,
      branchId ?? null,
      jobId,
      workerResult
    );

    return finalized;
  },
});
