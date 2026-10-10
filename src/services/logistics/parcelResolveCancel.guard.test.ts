import { describe, it, expect, vi } from 'vitest';
import { resolveCancelPending } from './parcelResolveCancel';

describe('resolveCancelPending 2분 가드 테스트', () => {
  it('1분 경과: 202 IN_PROGRESS 반환, 업체 조회 0회, 쓰기 0회', async () => {
    const nowMs = 1000000;
    const cancelRequestedAt = nowMs - 60000; // 1분 전

    const lookupSpy = vi.fn();
    const mockIssuer = {
      finalityMinutes: 10,
      lookup: lookupSpy,
    } as any;

    const mockDb = {
      collection: vi.fn(),
      runTransaction: vi.fn(),
    };

    const target = {
      cc: 'COMP_A',
      issueId: 'ISSUE_1',
      issue: {
        state: 'CANCEL_PENDING',
        cancel_requested_at: cancelRequestedAt,
        vendor_order_no: 'VO_123',
      },
      issuer: mockIssuer,
      ctx: {} as any,
      nowMs,
    };

    const actor = { uid: 'system:parcel-cron', company_code: 'COMP_A' };
    const res = await resolveCancelPending(mockDb, actor, target);

    expect(res.status).toBe(202);
    expect(res.body.code).toBe('IN_PROGRESS');
    expect(res.body.state).toBe('CANCEL_PENDING');
    expect(lookupSpy).toHaveBeenCalledTimes(0);
    expect(mockDb.collection).toHaveBeenCalledTimes(0);
    expect(mockDb.runTransaction).toHaveBeenCalledTimes(0);
  });

  it('3분 경과: 기존 동작 실행 (업체 조회 호출)', async () => {
    const nowMs = 1000000;
    const cancelRequestedAt = nowMs - 180000; // 3분 전

    const lookupSpy = vi.fn().mockResolvedValue({
      ok: true,
      tracking_number: '6891234567',
    });
    const mockIssuer = {
      finalityMinutes: 10,
      lookup: lookupSpy,
    } as any;

    const store = new Map<string, any>([
      ['Companies/COMP_A/WaybillIssues/ISSUE_2', {
        state: 'CANCEL_PENDING',
        tracking_number: '6891234567',
        shipment_id: 'SH_1',
        carrier_code: 'CJ',
      }],
      ['Companies/COMP_A/Shipments/SH_1', { parcel_issue_pending: 1, waybills: [] }],
      ['Companies/COMP_A/CarrierContracts/CJ', { in_flight: 1 }],
      ['Companies/COMP_A/System_Idempotency_Logs/usage_waybill_issue_ISSUE_2', { charge: {} }],
    ]);

    const mockRef = (path: string): any => ({
      path,
      id: path.split('/').pop() || '',
      get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
      collection: (sub: string) => ({
        doc: (id: string) => mockRef(`${path}/${sub}/${id}`),
      }),
    });

    const mockDb = {
      collection: (col: string) => ({
        doc: (id: string) => mockRef(`${col}/${id}`),
      }),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: async (r: any) => ({
            exists: store.has(r.path),
            data: () => store.get(r.path),
          }),
          set: (r: any, d: any) => store.set(r.path, d),
          update: (r: any, d: any) => store.set(r.path, { ...(store.get(r.path) || {}), ...d }),
        };
        return cb(tx);
      }),
    };

    const target = {
      cc: 'COMP_A',
      issueId: 'ISSUE_2',
      issue: {
        state: 'CANCEL_PENDING',
        cancel_requested_at: cancelRequestedAt,
        vendor_order_no: 'VO_456',
        shipment_id: 'SH_1',
        carrier_code: 'CJ',
      },
      issuer: mockIssuer,
      ctx: {} as any,
      nowMs,
    };

    const actor = { uid: 'system:parcel-cron', company_code: 'COMP_A' };
    const res = await resolveCancelPending(mockDb, actor, target);

    expect(res.status).toBe(200);
    expect(lookupSpy).toHaveBeenCalledTimes(1);
    expect(lookupSpy).toHaveBeenCalledWith('VO_456', target.ctx);
  });

  const dummyDb = { collection: vi.fn(), runTransaction: vi.fn() };
  function makeTarget(cancelAgeMs: number, vendorOrderNo = 'VO_X', lookupSpy = vi.fn().mockResolvedValue({ code: 'NOT_FOUND' })) {
    const nowMs = 1000000;
    return {
      nowMs,
      lookupSpy,
      target: {
        cc: 'COMP_A',
        issueId: 'ISSUE_X',
        issue: {
          state: 'CANCEL_PENDING',
          cancel_requested_at: nowMs - cancelAgeMs,
          vendor_order_no: vendorOrderNo,
        },
        issuer: { finalityMinutes: 10, lookup: lookupSpy } as any,
        ctx: {} as any,
        nowMs,
      },
    };
  }

  it('사람 실행자({uid: "user-1"})도 2분 안이면 202 반환 및 업체 호출 0회', async () => {
    const { target, lookupSpy } = makeTarget(60000);
    const actor = { uid: 'user-1', company_code: 'COMP_A' };
    const res = await resolveCancelPending(dummyDb, actor, target);

    expect(res.status).toBe(202);
    expect(res.body.code).toBe('IN_PROGRESS');
    expect(lookupSpy).toHaveBeenCalledTimes(0);
    expect(dummyDb.runTransaction).toHaveBeenCalledTimes(0);
  });

  it('2분 경계값: 119999ms는 202 IN_PROGRESS·업체 0회, 120000ms는 업체 조회 진행', async () => {
    const actor = { uid: 'user-edge', company_code: 'COMP_A' };

    const under = makeTarget(119999, 'VO_EDGE');
    const res119 = await resolveCancelPending(dummyDb, actor, under.target);
    expect(res119.status).toBe(202);
    expect(res119.body.code).toBe('IN_PROGRESS');
    expect(under.lookupSpy).toHaveBeenCalledTimes(0);

    const over = makeTarget(120000, 'VO_EDGE');
    const res120 = await resolveCancelPending(dummyDb, actor, over.target);
    expect(res120.status).toBe(200);
    expect(over.lookupSpy).toHaveBeenCalledTimes(1);
    expect(over.lookupSpy).toHaveBeenCalledWith('VO_EDGE', over.target.ctx);
  });

  it('아이디에 cron 글자가 든 사람(user-cron)도 동일하게 2분 규칙 적용', async () => {
    const actor = { uid: 'user-cron-admin', company_code: 'COMP_A' };

    const under = makeTarget(30000);
    const resUnder = await resolveCancelPending(dummyDb, actor, under.target);
    expect(resUnder.status).toBe(202);
    expect(resUnder.body.code).toBe('IN_PROGRESS');
    expect(under.lookupSpy).toHaveBeenCalledTimes(0);

    const over = makeTarget(150000);
    const resOver = await resolveCancelPending(dummyDb, actor, over.target);
    expect(resOver.status).toBe(200);
    expect(over.lookupSpy).toHaveBeenCalledTimes(1);
  });
});
