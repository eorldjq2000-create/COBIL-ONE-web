import type { Client } from 'pg';
import type { ObjectStore } from '../../storage/objectStore';
import { deleteAndVerifyObject } from './objects';
import type { ReservedTarget } from './reserve';
import type { DestructionWorkerResult } from './types';

export async function executeDestructionWorker(
  client: Client,
  targets: ReservedTarget[],
  initialBlockedCount: number,
  customStore?: ObjectStore
): Promise<DestructionWorkerResult> {
  let destroyedCount = 0;
  let failedCount = 0;
  const blockedCount = initialBlockedCount;
  const results = [];

  for (const { item, fileObject } of targets) {
    // 실제 저장소에서 객체 삭제 및 부재 검증 실행
    const verification = await deleteAndVerifyObject(fileObject.object_key, customStore);

    if (verification.success && verification.verifiedAbsent) {
      // 1. 객체 부재 검증 완료 시에만 PURGED / DESTROYED 전이
      await client.query(
        `UPDATE app.file_object
         SET status = 'PURGED', updated_at = clock_timestamp()
         WHERE id = $1`,
        [fileObject.id]
      );
      await client.query(
        `UPDATE app.destruction_item
         SET status = 'DESTROYED', updated_at = clock_timestamp()
         WHERE id = $1`,
        [item.id]
      );
      destroyedCount++;
      results.push({
        itemId: item.id,
        resourceId: fileObject.id,
        bucket: fileObject.bucket,
        objectKey: fileObject.object_key,
        success: true,
        verifiedAbsent: true,
      });
    } else {
      // 2. 미삭제, 검증 실패, 403, 500, timeout인 경우: FAILED 기록
      await client.query(
        `UPDATE app.destruction_item
         SET status = 'FAILED', updated_at = clock_timestamp()
         WHERE id = $1`,
        [item.id]
      );
      failedCount++;
      results.push({
        itemId: item.id,
        resourceId: fileObject.id,
        bucket: fileObject.bucket,
        objectKey: fileObject.object_key,
        success: false,
        verifiedAbsent: false,
        error: verification.error,
      });
    }
  }

  return {
    destroyedCount,
    blockedCount,
    failedCount,
    results,
  };
}
