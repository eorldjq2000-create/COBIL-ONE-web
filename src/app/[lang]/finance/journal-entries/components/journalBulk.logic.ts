/**
 * JBULK1 — 승인 대기 전표 일괄 확정 순수 로직
 */

export function chunkIds(ids: string[], size = 100): string[][] {
  const chunkSize = size <= 0 ? 100 : size;
  // 중복 제거 후 순서 유지
  const uniqueIds = ids.filter((id, index) => ids.indexOf(id) === index);
  if (uniqueIds.length === 0) {
    return [];
  }
  const chunks: string[][] = [];
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    chunks.push(uniqueIds.slice(i, i + chunkSize));
  }
  return chunks;
}

export interface BulkConfirmResult {
  posted: number;
  skipped: number;
  unbalanced: string[];
  stoppedReason: string | null;
}

export type PostChunkFn = (ids: string[]) => Promise<{ status: number; body: any }>;

export async function bulkConfirm(
  ids: string[],
  post: PostChunkFn
): Promise<BulkConfirmResult> {
  const result: BulkConfirmResult = {
    posted: 0,
    skipped: 0,
    unbalanced: [],
    stoppedReason: null,
  };

  const chunks = chunkIds(ids, 100);
  if (chunks.length === 0) {
    return result;
  }

  for (const chunk of chunks) {
    const res = await post(chunk);

    if (res.status === 200) {
      const updatedCount = Array.isArray(res.body?.updated) ? res.body.updated.length : 0;
      const skippedCount = Array.isArray(res.body?.skipped) ? res.body.skipped.length : 0;
      result.posted += updatedCount;
      result.skipped += skippedCount;
      continue;
    }

    if (res.status === 409) {
      if (res.body?.code === 'ACCOUNTING_MONTH_LOCKED') {
        result.stoppedReason = res.body?.error || '일괄 확정 중 오류';
        break;
      }

      const unbalancedList: string[] = Array.isArray(res.body?.unbalanced_ids)
        ? res.body.unbalanced_ids
        : [];

      if (unbalancedList.length > 0) {
        result.unbalanced.push(...unbalancedList);
        const remaining = chunk.filter((id) => !unbalancedList.includes(id));
        if (remaining.length > 0) {
          const retryRes = await post(remaining);
          if (retryRes.status === 200) {
            const updatedCount = Array.isArray(retryRes.body?.updated) ? retryRes.body.updated.length : 0;
            const skippedCount = Array.isArray(retryRes.body?.skipped) ? retryRes.body.skipped.length : 0;
            result.posted += updatedCount;
            result.skipped += skippedCount;
            continue;
          } else {
            result.stoppedReason = retryRes.body?.error || '일괄 확정 중 오류';
            break;
          }
        } else {
          continue;
        }
      } else {
        result.stoppedReason = res.body?.error || '일괄 확정 중 오류';
        break;
      }
    } else {
      result.stoppedReason = res.body?.error || '일괄 확정 중 오류';
      break;
    }
  }

  return result;
}
