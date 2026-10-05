import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processFirestoreOutboxRelay } from './outboxFirestoreRelay';

function createFirestoreRelayContext() {
  const bulkOps: Array<{ op: string; path: string; data?: any }> = [];
  let onWriteErrorCallback: ((err: any) => boolean) | null = null;
  let isClosed = false;

  const bulkWriter = {
    onWriteError: vi.fn((cb: (err: any) => boolean) => {
      onWriteErrorCallback = cb;
    }),
    update: vi.fn((ref: any, data: any) => {
      bulkOps.push({ op: 'update', path: ref.path, data });
    }),
    set: vi.fn((ref: any, data: any) => {
      bulkOps.push({ op: 'set', path: ref.path, data });
    }),
    delete: vi.fn((ref: any) => {
      bulkOps.push({ op: 'delete', path: ref.path });
    }),
    close: vi.fn(async () => {
      isClosed = true;
    }),
  };

  const groupDocsMap = new Map<string, any[]>();

  const adminDb: any = {
    bulkWriter: vi.fn(() => bulkWriter),
    collectionGroup: vi.fn((groupName: string) => ({
      where: vi.fn(() => ({
        limit: vi.fn(() => ({
          get: vi.fn(async () => ({
            docs: groupDocsMap.get(groupName) || [],
          })),
        })),
        where: vi.fn(() => ({
          limit: vi.fn(() => ({
            get: vi.fn(async () => ({
              docs: groupDocsMap.get(groupName) || [],
            })),
          })),
        })),
      })),
    })),
  };

  return { adminDb, bulkWriter, bulkOps, groupDocsMap, getErrorCb: () => onWriteErrorCallback, getIsClosed: () => isClosed };
}

describe('outboxRelay.behavior2 - outboxFirestoreRelay 동작 검증', () => {
  let ctx: ReturnType<typeof createFirestoreRelayContext>;

  beforeEach(() => { ctx = createFirestoreRelayContext(); });

  it('가예약 해제: 30분 경과된 InventoryReservations 문서만 RELEASED 처리', async () => {
    const now = Date.now();
    const staleTime = new Date(now - 35 * 60 * 1000).toISOString(); // 35분 전
    const recentTime = new Date(now - 10 * 60 * 1000).toISOString(); // 10분 전

    ctx.groupDocsMap.set('InventoryReservations', [
      { id: 'res_stale', ref: { path: 'Companies/C1/InventoryReservations/res_stale' }, data: () => ({ created_at: staleTime }) },
      { id: 'res_recent', ref: { path: 'Companies/C1/InventoryReservations/res_recent' }, data: () => ({ created_at: recentTime }) },
    ]);

    const count = await processFirestoreOutboxRelay(ctx.adminDb);
    expect(count).toBe(1);
    expect(ctx.bulkOps).toHaveLength(1);
    expect(ctx.bulkOps[0]).toMatchObject({
      op: 'update',
      path: 'Companies/C1/InventoryReservations/res_stale',
      data: expect.objectContaining({ status: 'RELEASED' }),
    });
    expect(ctx.getIsClosed()).toBe(true);
  });

  it('[결함 후보] TransactionalOutbox: 실제 브로커 발송 없이 PROCESSED로 즉시 상태 변경', async () => {
    ctx.groupDocsMap.set('TransactionalOutbox', [
      { id: 'box_1', ref: { path: 'Companies/C1/TransactionalOutbox/box_1' }, data: () => ({ event: 'USER_CREATED' }) },
      { id: 'box_2', ref: { path: 'Companies/C1/TransactionalOutbox/box_2' }, data: () => ({ event: 'ORDER_PLACED' }) },
    ]);

    const count = await processFirestoreOutboxRelay(ctx.adminDb);
    expect(count).toBe(2);
    expect(ctx.bulkOps).toHaveLength(2);
    expect(ctx.bulkOps[0].data.status).toBe('PROCESSED');
    expect(ctx.bulkOps[1].data.status).toBe('PROCESSED');
  });

  it('지원서 파기: 3년 경과 지원서 삭제 및 부모 회사 AccessLogs 로그 기록 (parent 부재 안전 처리)', async () => {
    const fourYearsAgo = new Date(Date.now() - 4 * 365 * 24 * 60 * 60 * 1000).toISOString();
    const accessLogsDocMock = { path: 'Companies/C1/AccessLogs/LOG_AUTO' };

    const docWithParent = {
      id: 'app_old',
      data: () => ({ created_at: fourYearsAgo }),
      ref: {
        path: 'Companies/C1/Applications/app_old',
        parent: { parent: { collection: () => ({ doc: () => accessLogsDocMock }) } },
      },
    };
    const docOrphan = {
      id: 'app_orphan',
      data: () => ({ created_at: fourYearsAgo }),
      ref: { path: 'RootApplications/app_orphan', parent: { parent: null } },
    };

    ctx.groupDocsMap.set('Applications', [docWithParent, docOrphan]);

    const count = await processFirestoreOutboxRelay(ctx.adminDb);
    expect(count).toBe(2);
    expect(ctx.bulkOps.filter((o) => o.op === 'delete')).toHaveLength(2);

    const logSetOp = ctx.bulkOps.find((o) => o.op === 'set');
    expect(logSetOp).toBeDefined();
    expect(logSetOp?.path).toBe('Companies/C1/AccessLogs/LOG_AUTO');
    expect(logSetOp?.data.event).toBe('APPLICATION_PURGE_AUTO_CRON');
  });

  it('처리 대상 0건 시: bulkWriter.close() 미호출 및 0 반환', async () => {
    const count = await processFirestoreOutboxRelay(ctx.adminDb);
    expect(count).toBe(0);
    expect(ctx.bulkOps).toHaveLength(0);
    expect(ctx.getIsClosed()).toBe(false);
  });

  it('bulkWriter onWriteError: 5회 미만 시 재시도(true), 5회 이상 시 영구 실패(false)', async () => {
    await processFirestoreOutboxRelay(ctx.adminDb);
    const cb = ctx.getErrorCb();
    expect(cb).not.toBeNull();

    const mockErr4 = { failedAttempts: 4, documentRef: { path: 'test/path' }, message: 'timeout' };
    const mockErr5 = { failedAttempts: 5, documentRef: { path: 'test/path' }, message: 'fatal' };

    expect(cb!(mockErr4)).toBe(true);
    expect(cb!(mockErr5)).toBe(false);
  });
});
