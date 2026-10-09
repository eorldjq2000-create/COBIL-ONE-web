import { describe, it, expect } from 'vitest';
import { issueParcel } from '@/services/logistics/parcelIssue';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import type { IssueInput } from '@/lib/logistics/parcel/issueInput';

describe('Logistics Parcel Isolation & Matrix Tests (§11 ①, ⑥, ⑩, viewer)', () => {
  const input: IssueInput = {
    shipment_id: 'ship-target',
    carrier_code: 'CJ',
    recipient: {
      name: '김철수',
      phone: '01098765432',
      zip: '04524',
      address: '서울 중구 세종대로 110',
    },
    parcel: { item_name: '보안 격리 테스트', size: 'S' },
    boxes: 1,
  };

  const createMockDb = (customData: Record<string, any> = {}) => {
    const store = new Map<string, any>();
    let writeCount = 0;

    // Company A setup
    store.set('Companies/COMP_A/CarrierContracts/CJ', {
      active: true, approval: 'APPROVED', in_flight: 0, issuer: 'mock', ...customData.contractA,
    });
    store.set('SystemConfig/UsagePricing', { waybill_issue: { charging_enabled: false } });
    store.set('System_Config/MasterAPIs', { kill_switches: { parcel_issue: true } });
    store.set('system_config/global_apis', { goodsflow_api_key: 'gf-key', parcel_mode: 'test' });
    store.set('Companies/COMP_A', { ai_token_balance: 10000 });

    // Company B setup (Target shipment belongs to COMP_B)
    store.set('Companies/COMP_B/Shipments/ship-target', {
      order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: 0, waybills: [],
    });

    const makeDocRef = (path: string, id: string): any => ({
      path, id,
      get: async () => ({ exists: store.get(path) !== undefined, data: () => store.get(path) || {} }),
      collection: (sub: string) => ({
        doc: (subId: string) => makeDocRef(`${path}/${sub}/${subId}`, subId),
        where: () => ({ isQuery: true, get: async () => ({ docs: [] }) }),
      }),
    });

    return {
      store,
      getWriteCount: () => writeCount,
      collection: (col: string) => ({ doc: (id: string) => makeDocRef(`${col}/${id}`, id) }),
      doc: (p: string) => makeDocRef(p, p.split('/').pop() || ''),
      runTransaction: async (fn: any) => {
        const strictTx = new StrictTransaction({
          get: async (ref: any) => {
            const path = ref.path || ref;
            const data = store.get(path);
            const id = ref.id || (typeof path === 'string' ? path.split('/').pop() : '');
            return { id, exists: data !== undefined, docs: [], data: () => data || {} };
          },
          set: (ref: any, data: any, opts?: any) => {
            writeCount++;
            const path = ref.path || ref;
            const cur = store.get(path) || {};
            store.set(path, opts?.merge ? { ...cur, ...data } : data);
          },
          update: (ref: any, data: any) => {
            writeCount++;
            const path = ref.path || ref;
            const cur = store.get(path) || {};
            store.set(path, { ...cur, ...data });
          },
        });
        return fn(strictTx);
      },
    };
  };

  it('§11 행렬 ①: 타사 출하 요청 시 404 SHIPMENT_NOT_FOUND, 쓰기 0, 업체 호출 0', async () => {
    const db = createMockDb();
    const actorA = { uid: 'user-a', company_code: 'COMP_A', userData: { role: 'admin', branch: 'br-hq' } };
    let vendorCalls = 0;
    const mockIssuer = {
      id: 'mock', finalityMinutes: 120, checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => { vendorCalls++; return { ok: true as const, trackingNumber: '68900000000' }; },
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }),
      cancel: async () => ({ ok: true as const }),
    };

    await expect(issueParcel(db, actorA, input, 'idem-matrix-1-key-16ch', {
      nowMs: 1000, selectIssuerFn: () => mockIssuer as any,
    })).rejects.toMatchObject({ status: 404, code: 'SHIPMENT_NOT_FOUND' });

    expect(db.getWriteCount()).toBe(0);
    expect(vendorCalls).toBe(0);
  });

  it('§11 행렬 ⑥: 타 지점 출하 요청 시 403 반환, 쓰기 0, 업체 호출 0', async () => {
    const db = createMockDb();
    db.store.set('Companies/COMP_A/Shipments/ship-seoul', {
      order_status: 'READY', status: 'READY', branch_id: 'br-seoul',
      branch_uid: 'br-seoul', parcel_issue_pending: 0, waybills: [],
    });

    const actorBusan = {
      uid: 'user-busan', company_code: 'COMP_A',
      userData: { role: 'user', branch: 'br-busan', rank: '사원' },
    };
    let vendorCalls = 0;
    const mockIssuer = {
      id: 'mock', finalityMinutes: 120, checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => { vendorCalls++; return { ok: true as const, trackingNumber: '68900000000' }; },
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }),
      cancel: async () => ({ ok: true as const }),
    };

    const branchInput = { ...input, shipment_id: 'ship-seoul' };
    await expect(issueParcel(db, actorBusan, branchInput, 'idem-matrix-6-key-16ch', {
      nowMs: 1000, selectIssuerFn: () => mockIssuer as any,
    })).rejects.toMatchObject({ status: 403 });

    expect(db.getWriteCount()).toBe(0);
    expect(vendorCalls).toBe(0);
  });

  it('§11 행렬 ⑩: 운영 환경 + 키 없음 + MOCK 계약 시 409 PARCEL_PROVIDER_OFF, 쓰기 0, 업체 호출 0', async () => {
    const db = createMockDb();
    db.store.set('Companies/COMP_A/Shipments/ship-target', {
      order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: 0, waybills: [],
    });
    db.store.set('system_config/global_apis', { goodsflow_api_key: '' });
    db.store.set('Companies/COMP_A/CarrierContracts/CJ', {
      active: true, approval: 'APPROVED', in_flight: 0, issuer: 'mock',
    });

    const actor = { uid: 'user-hq', company_code: 'COMP_A', userData: { role: 'admin', branch: 'br-hq' } };
    let vendorCalls = 0;
    const mockIssuer = {
      id: 'mock', finalityMinutes: 120, checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => { vendorCalls++; return { ok: true as const, trackingNumber: '68900000000' }; },
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }),
      cancel: async () => ({ ok: true as const }),
    };

    await expect(issueParcel(db, actor, input, 'idem-matrix-10-key-16c', {
      nowMs: 1000, env: { VERCEL_ENV: 'production' }, selectIssuerFn: () => mockIssuer as any,
    })).rejects.toMatchObject({ status: 409, code: 'PARCEL_PROVIDER_OFF' });

    expect(db.getWriteCount()).toBe(0);
    expect(vendorCalls).toBe(0);
  });

  it('viewer 권한인 경우 403 PARCEL_FORBIDDEN, 쓰기 0, 업체 호출 0', async () => {
    const db = createMockDb();
    db.store.set('Companies/COMP_A/Shipments/ship-target', {
      order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: 0, waybills: [],
    });
    const viewerActor = { uid: 'user-view', company_code: 'COMP_A', userData: { role: 'viewer', branch: 'br-hq' } };
    let vendorCalls = 0;
    const mockIssuer = {
      id: 'mock', finalityMinutes: 120, checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => { vendorCalls++; return { ok: true as const, trackingNumber: '68900000000' }; },
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }),
      cancel: async () => ({ ok: true as const }),
    };

    await expect(issueParcel(db, viewerActor, input, 'idem-viewer-1-key-16ch', {
      nowMs: 1000, selectIssuerFn: () => mockIssuer as any,
    })).rejects.toMatchObject({ status: 403, code: 'PARCEL_FORBIDDEN' });

    expect(db.getWriteCount()).toBe(0);
    expect(vendorCalls).toBe(0);
  });
});
