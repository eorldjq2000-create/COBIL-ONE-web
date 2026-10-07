import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase-admin/firestore", () => ({
  FieldValue: {
    increment: vi.fn((n: number) => ({ _increment: n })),
    serverTimestamp: vi.fn(() => "MOCK_TIMESTAMP"),
  },
}));

vi.mock("@/lib/db/processConfirmShipment", () => ({
  processConfirmShipment: vi.fn(),
}));

import { handleCreateEstimate, handleAcceptEstimate } from "./estimates";
import type { ScmActionContext } from "./types";

describe("estimates.ts branch_uid recording (BR-D3)", () => {
  let setCalls: Array<{ ref: any; data: any }>;
  let mockUserData: any;
  let mockEstimateData: any;

  const estimateRef = { id: "EST-1", path: "Estimates/EST-1", collection: vi.fn(() => ({ doc: vi.fn(() => ({ id: 'item-1' })) })) };
  const poRef = { id: "PO-1", path: "PurchaseOrders/PO-1" };

  const adminDb = {
    collection: vi.fn((col: string) => {
      if (col === "Users") {
        return {
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({
              exists: mockUserData !== null,
              data: () => mockUserData || {},
            })),
          })),
        };
      }
      return {
        doc: vi.fn(() => ({ id: 'doc' })),
      };
    }),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      const tx = {
        get: vi.fn(async (ref: any) => {
          if (ref === estimateRef) {
            return {
              exists: mockEstimateData !== null,
              data: () => mockEstimateData,
            };
          }
          return { exists: false, data: () => ({}) };
        }),
        set: vi.fn((ref: any, data: any) => {
          setCalls.push({ ref, data });
        }),
        update: vi.fn(),
      };
      return cb(tx);
    }),
  };

  const companyRef = {
    collection: vi.fn((sub: string) => {
      if (sub === "Estimates") {
        return {
          doc: vi.fn((id?: string) => estimateRef),
        };
      }
      if (sub === "PurchaseOrders") {
        return {
          doc: vi.fn(() => poRef),
        };
      }
      return {
        doc: vi.fn(() => ({ id: 'other' })),
      };
    }),
  };

  beforeEach(() => {
    setCalls = [];
    mockUserData = null;
    mockEstimateData = null;
  });

  it('(a) handleCreateEstimate: 작성자 branch_uid B1 -> Estimates.branch_uid B1', async () => {
    mockUserData = { branch_uid: 'B1' };
    const ctx: ScmActionContext = {
      payload: { estimateData: { title: '견적1' } },
      companyRef,
      adminDb,
      uid: 'user-1',
      company_code: 'COMP-A',
    };
    const res = await handleCreateEstimate(ctx);
    expect(res.status).toBe(200);
    const estCall = setCalls.find(c => c.ref === estimateRef);
    expect(estCall?.data.branch_uid).toBe('B1');
  });

  it('(c) handleCreateEstimate: payload branch_uid X 무시하고 서버 값 유지', async () => {
    mockUserData = { branch_uid: 'B1' };
    const ctx: ScmActionContext = {
      payload: { estimateData: { title: '견적1', branch_uid: 'ATTACKER' } },
      companyRef,
      adminDb,
      uid: 'user-1',
      company_code: 'COMP-A',
    };
    const res = await handleCreateEstimate(ctx);
    expect(res.status).toBe(200);
    const estCall = setCalls.find(c => c.ref === estimateRef);
    expect(estCall?.data.branch_uid).toBe('B1');
  });

  it('(d) handleAcceptEstimate: 원천 estimate 의 branch_uid 가 PurchaseOrder 에 전파', async () => {
    mockUserData = { branch_uid: 'B-ACTOR' };
    mockEstimateData = { status: 'PENDING', supplier_id: 'sup-1', branch_uid: 'B-EST' };
    const ctx: ScmActionContext = {
      payload: { estimateId: 'EST-1' },
      companyRef,
      adminDb,
      uid: 'user-1',
      company_code: 'COMP-A',
    };
    const res = await handleAcceptEstimate(ctx);
    expect(res.status).toBe(200);
    const poCall = setCalls.find(c => c.ref === poRef);
    expect(poCall?.data.branch_uid).toBe('B-EST');
  });

  it('(f) handleAcceptEstimate: 이미 수락된 견적은 거절(409) -> PO 쓰기 0', async () => {
    mockEstimateData = { status: 'ACCEPTED', supplier_id: 'sup-1' };
    const ctx: ScmActionContext = {
      payload: { estimateId: 'EST-1' },
      companyRef,
      adminDb,
      uid: 'user-1',
      company_code: 'COMP-A',
    };
    const res = await handleAcceptEstimate(ctx);
    expect(res.status).toBe(409);
    expect(setCalls.length).toBe(0);
  });
});
