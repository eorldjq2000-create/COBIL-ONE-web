import { beforeEach, describe, expect, it, vi } from 'vitest';
import { confirmInbound850, edi850Key } from './inboundConfirm';
import { EdiServiceError } from './partnerService';
import { SalesService } from '@/services/sales.service';
import * as permMod from './ediPermissions';

vi.mock('@/services/sales.service', () => ({
  SalesService: { createOrder: vi.fn() },
}));

function buildDb(store: {
  docs?: Record<string, any>; partners?: Record<string, any>;
  idem?: Record<string, any>; orders?: Record<string, any>; switchOn?: boolean;
}) {
  const { docs = {}, partners = {}, idem = {}, orders = {} } = store;
  let writes = 0;
  let txQueue = Promise.resolve();

  const makeDoc = (col: string, id: string) => ({
    id,
    get: vi.fn(async () => {
      const data = col === 'EdiDocuments' ? docs[id] : col === 'EdiPartners' ? partners[id] : col === 'System_Idempotency_Logs' ? idem[id] : orders[id];
      return { exists: Boolean(data), data: () => data };
    }),
    update: vi.fn(async (patch: any) => { writes++; if (col === 'EdiDocuments') docs[id] = { ...docs[id], ...patch }; }),
    set: vi.fn(async (data: any) => { writes++; if (col === 'System_Idempotency_Logs') idem[id] = data; }),
  });

  return {
    getWritesCount: () => writes,
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: vi.fn(async () => ({ exists: true, data: () => ({ branch_isolation: Boolean(store.switchOn) }) })),
        collection: vi.fn((subCol: string) => ({ doc: vi.fn((subId: string) => makeDoc(subCol, subId)) })),
      })),
    })),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => new Promise((resolve, reject) => {
      txQueue = txQueue.then(async () => {
        try {
          const tx = {
            get: vi.fn(async (ref: any) => ref.get()),
            update: vi.fn(async (ref: any, patch: any) => ref.update(patch)),
            set: vi.fn(async (ref: any, data: any) => ref.set(data)),
          };
          resolve(await cb(tx));
        } catch (e) { reject(e); }
      });
    })),
  };
}

const mockActor = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'HQ' } };

describe('confirmInbound850 (§8-9 EDI 850 confirmation & lease recovery)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(permMod, 'canEdiConfirm').mockResolvedValue(true);
    (SalesService.createOrder as any).mockResolvedValue('SO-2026-001');
  });

  it('확정 동시 두 번 → 하나는 CONFIRM_IN_PROGRESS·수주 1건', async () => {
    const docs = { 'doc-1': { partner_id: 'p1', status: 'DRAFTED', parsed: { lines: [{ item_id: 'it1', qty: 5, unit_price: 1000, match: 'OK' }] } } };
    const partners = { p1: { client_id: 'cl1', client_name: '고객1' } };
    const db = buildDb({ docs, partners });

    const [r1, r2] = await Promise.allSettled([
      confirmInbound850(db, mockActor, 'doc-1', 1000),
      confirmInbound850(db, mockActor, 'doc-1', 1000),
    ]);
    const successes = [r1, r2].filter((r) => r.status === 'fulfilled');
    const failures = [r1, r2].filter((r) => r.status === 'rejected');
    expect(successes.length).toBe(1);
    expect(failures.length).toBe(1);
    expect((failures[0] as any).reason.code).toBe('CONFIRM_IN_PROGRESS');
    expect(SalesService.createOrder).toHaveBeenCalledTimes(1);
  });

  it('수주 생성 직후 실패 재시도 → Idempotency collision 경로로 같은 sales_order_id', async () => {
    const key = edi850Key('doc-1');
    const docs: Record<string, any> = { 'doc-1': { partner_id: 'p1', status: 'DRAFTED', parsed: { lines: [{ item_id: 'it1', qty: 2, unit_price: 500, match: 'OK' }] } } };
    const partners = { p1: { client_id: 'cl1', client_name: '고객1' } };
    const idem: Record<string, any> = {};
    const db = buildDb({ docs, partners, idem });

    (SalesService.createOrder as any).mockImplementationOnce(async () => {
      idem[key] = { order_id: 'SO-COLLISION-1' };
      throw new Error('Idempotency collision: Duplicate request detected');
    });

    const res = await confirmInbound850(db, mockActor, 'doc-1', 1000);
    expect(res.sales_order_id).toBe('SO-COLLISION-1');
    expect(docs['doc-1'].status).toBe('CONFIRMED');
    expect(docs['doc-1'].sales_order_id).toBe('SO-COLLISION-1');
  });

  it('리스 복구: ⓐ 트랜잭션 A 뒤 죽음 + 리스 안 지남 → 409, 지남 → 이어받아 수주 1건 확정', async () => {
    const docs = { 'doc-1': { partner_id: 'p1', status: 'CONFIRMING', confirm_lease_until: 120000, parsed: { lines: [{ item_id: 'it1', qty: 1, unit_price: 100, match: 'OK' }] } } };
    const partners = { p1: { client_id: 'cl1', client_name: '고객1' } };
    const db = buildDb({ docs, partners });

    await expect(confirmInbound850(db, mockActor, 'doc-1', 60000)).rejects.toMatchObject({ code: 'CONFIRM_IN_PROGRESS' });
    expect(SalesService.createOrder).toHaveBeenCalledTimes(0);

    const res = await confirmInbound850(db, mockActor, 'doc-1', 150000);
    expect(res.sales_order_id).toBe('SO-2026-001');
    expect(SalesService.createOrder).toHaveBeenCalledTimes(1);
    expect(docs['doc-1'].status).toBe('CONFIRMED');
  });

  it('리스 복구: ⓑ 수주 생성 뒤 ③ 전에 죽음 + 리스 지남 → 멱등 로그 order_id 로 CONFIRMED·createOrder 0회', async () => {
    const key = edi850Key('doc-1');
    const docs = { 'doc-1': { partner_id: 'p1', status: 'CONFIRMING', confirm_lease_until: 120000, parsed: { lines: [{ item_id: 'it1', qty: 1, unit_price: 100, match: 'OK' }] } } };
    const partners = { p1: { client_id: 'cl1', client_name: '고객1' } };
    const idem = { [key]: { order_id: 'SO-RECOVERED-99' } };
    const db = buildDb({ docs, partners, idem });

    const res = await confirmInbound850(db, mockActor, 'doc-1', 150000);
    expect(res.sales_order_id).toBe('SO-RECOVERED-99');
    expect(SalesService.createOrder).toHaveBeenCalledTimes(0);
    expect(docs['doc-1'].status).toBe('CONFIRMED');
  });

  it('리스 복구: ⓒ 이어받기 요청 두 개 동시 → 한쪽만 A 통과', async () => {
    const docs = { 'doc-1': { partner_id: 'p1', status: 'CONFIRMING', confirm_lease_until: 120000, parsed: { lines: [{ item_id: 'it1', qty: 1, unit_price: 100, match: 'OK' }] } } };
    const partners = { p1: { client_id: 'cl1', client_name: '고객1' } };
    const db = buildDb({ docs, partners });

    const [r1, r2] = await Promise.allSettled([
      confirmInbound850(db, mockActor, 'doc-1', 150000),
      confirmInbound850(db, mockActor, 'doc-1', 150000),
    ]);
    const successes = [r1, r2].filter((r) => r.status === 'fulfilled');
    const failures = [r1, r2].filter((r) => r.status === 'rejected');
    expect(successes.length).toBe(1);
    expect(failures.length).toBe(1);
    expect((failures[0] as any).reason.code).toBe('CONFIRM_IN_PROGRESS');
  });

  it('수주 생성 업무 오류 → DRAFTED·리스 비움', async () => {
    const docs: Record<string, any> = { 'doc-1': { partner_id: 'p1', status: 'DRAFTED', parsed: { lines: [{ item_id: 'it1', qty: 1, unit_price: 100, match: 'OK' }] } } };
    const partners = { p1: { client_id: 'cl1', client_name: '고객1' } };
    const db = buildDb({ docs, partners });

    (SalesService.createOrder as any).mockRejectedValueOnce(new EdiServiceError(409, 'CREDIT_LIMIT_EXCEEDED'));

    await expect(confirmInbound850(db, mockActor, 'doc-1', 1000)).rejects.toMatchObject({ code: 'CREDIT_LIMIT_EXCEEDED' });
    expect(docs['doc-1'].status).toBe('DRAFTED');
    expect(docs['doc-1'].confirm_lease_until).toBeNull();
  });

  it('미연결 줄 → 409 LINES_UNMAPPED·createOrder 0', async () => {
    const docs = { 'doc-1': { partner_id: 'p1', status: 'PARSED', parsed: { lines: [{ item_id: null, qty: 1, unit_price: 100, match: 'UNMAPPED' }] } } };
    const partners = { p1: { client_id: 'cl1', client_name: '고객1' } };
    const db = buildDb({ docs, partners });

    await expect(confirmInbound850(db, mockActor, 'doc-1', 1000)).rejects.toMatchObject({ code: 'LINES_UNMAPPED', details: { count: 1 } });
    expect(SalesService.createOrder).toHaveBeenCalledTimes(0);
  });

  it('본문에 client_id 를 넣어도 파트너 거래처로 생성 (§8-7)', async () => {
    const docs = { 'doc-1': { partner_id: 'p1', client_id: 'EVIL_CLIENT', status: 'DRAFTED', parsed: { lines: [{ item_id: 'it1', qty: 1, unit_price: 100, match: 'OK' }] } } };
    const partners = { p1: { client_id: 'PARTNER_REAL_CLIENT', client_name: '진짜거래처' } };
    const db = buildDb({ docs, partners });

    await confirmInbound850(db, mockActor, 'doc-1', 1000);
    expect(SalesService.createOrder).toHaveBeenCalledWith(
      'COMP_A', expect.objectContaining({ client_id: 'PARTNER_REAL_CLIENT' }), expect.anything(), expect.anything(), expect.anything()
    );
  });

  it('다른 회사 문서 404·쓰기 0', async () => {
    const db = buildDb({});
    await expect(confirmInbound850(db, mockActor, 'doc-nonexistent', 1000)).rejects.toMatchObject({ code: 'DOCUMENT_NOT_FOUND', status: 404 });
    expect(db.getWritesCount()).toBe(0);
  });

  it('지점 격리 회사는 파트너 기본 지점이 요청자 범위 밖이면 403', async () => {
    const docs = { 'doc-1': { partner_id: 'p1', status: 'DRAFTED', branch_uid: 'B1', parsed: { lines: [{ item_id: 'it1', qty: 1, unit_price: 100, match: 'OK' }] } } };
    const partners = { p1: { client_id: 'c1', default_branch_uid: 'B2' } };
    const db = buildDb({ docs, partners, switchOn: true });
    const b1User = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'staff', branch_uid: 'B1' } };

    await expect(confirmInbound850(db, b1User, 'doc-1', 1000)).rejects.toMatchObject({ code: 'BRANCH_FORBIDDEN', status: 403 });
  });

  it('권한: canEdiConfirm false 면 403', async () => {
    vi.spyOn(permMod, 'canEdiConfirm').mockResolvedValueOnce(false);
    const db = buildDb({});
    await expect(confirmInbound850(db, mockActor, 'doc-1', 1000)).rejects.toMatchObject({ code: 'EDI_FORBIDDEN', status: 403 });
  });
});
