/** JBULK1·PGR150 — 승인 대기 전표 일괄 확정 순수 로직(v2 /api/v2/journal-entries/bulk-confirm) */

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

export interface BulkConfirmItem { id: string; row_version: string }
export interface BulkConfirmFailure { id: string; code: string }

export interface BulkConfirmResult {
  posted: number;
  skipped: number;
  unbalanced: string[];
  failed: BulkConfirmFailure[];
  stoppedReason: string | null;
}

export type PostChunkFn = (items: BulkConfirmItem[]) => Promise<{ status: number; body: any }>;

export const BULK_FAILURE_LABELS: Record<string, string> = {
  PERIOD_CLOSED: '마감된 달',
  STALE_VERSION: '다른 사용자가 먼저 수정',
  APPROVAL_REQUIRED: '결재 필요',
  FORBIDDEN: '권한 없음',
  NOT_FOUND: '전표 없음',
  INVALID_LINE_SCOPE: '지점·통화가 맞지 않는 줄',
};

export function describeFailures(failed: BulkConfirmFailure[]): string {
  const counts = new Map<string, number>();
  for (const f of failed) counts.set(f.code, (counts.get(f.code) ?? 0) + 1);
  return [...counts].map(([code, n]) => `${BULK_FAILURE_LABELS[code] ?? code} ${n}건`).join(', ');
}

function errorMessage(body: any): string {
  const message = body?.error?.message;
  return typeof message === 'string' && message ? message : '일괄 확정 중 오류';
}

export async function bulkConfirm(items: BulkConfirmItem[], post: PostChunkFn): Promise<BulkConfirmResult> {
  const result: BulkConfirmResult = { posted: 0, skipped: 0, unbalanced: [], failed: [], stoppedReason: null };
  const byId = new Map(items.map(item => [item.id, item]));
  for (const chunk of chunkIds(items.map(item => item.id), 100)) {
    const res = await post(chunk.map(id => byId.get(id) as BulkConfirmItem));
    if (res.status !== 200) {
      result.stoppedReason = errorMessage(res.body);
      break;
    }
    result.posted += Array.isArray(res.body?.posted) ? res.body.posted.length : 0;
    const failures: any[] = Array.isArray(res.body?.failed) ? res.body.failed : [];
    for (const f of failures) {
      if (f?.code === 'JOURNAL_ALREADY_POSTED') result.skipped += 1;
      else if (f?.code === 'INVALID_JOURNAL') result.unbalanced.push(String(f.id));
      else result.failed.push({ id: String(f?.id), code: String(f?.code) });
    }
  }
  return result;
}
