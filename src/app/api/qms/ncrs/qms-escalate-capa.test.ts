import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST as escalateCapa } from './[id]/escalate-capa/route';
import { NextRequest } from 'next/server';

const mockDbStore: Record<string, any> = {};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    runTransaction: vi.fn(async (cb: any) => {
      const tx = {
        get: vi.fn(async (ref: any) => ref.get()),
        set: vi.fn(async (ref: any, data: any, opts?: any) => ref.set(data, opts)),
        update: vi.fn(async (ref: any, data: any) => (ref.update ? ref.update(data) : ref.set(data, { merge: true }))),
        create: vi.fn(async (ref: any, data: any) => ref.set(data)),
      };
      return cb(tx);
    }),
    collection: vi.fn(() => ({
      doc: vi.fn((docId?: string) => {
        const id = docId || 'mock-doc-id';
        return {
          id,
          get: vi.fn(async () => ({
            exists: !!mockDbStore[id],
            data: () => mockDbStore[id],
          })),
          set: vi.fn(async (data: any, options?: any) => {
            if (options?.merge && mockDbStore[id]) {
              mockDbStore[id] = { ...mockDbStore[id], ...data };
            } else {
              mockDbStore[id] = data;
            }
          }),
          collection: vi.fn(() => ({
            doc: vi.fn((subId?: string) => {
              const subDocId = subId || 'mock-capa-id';
              return {
                id: subDocId,
                get: vi.fn(async () => ({
                  exists: !!mockDbStore[subDocId],
                  data: () => mockDbStore[subDocId],
                })),
                set: vi.fn(async (data: any, options?: any) => {
                  if (options?.merge && mockDbStore[subDocId]) {
                    mockDbStore[subDocId] = { ...mockDbStore[subDocId], ...data };
                  } else {
                    mockDbStore[subDocId] = data;
                  }
                }),
              };
            }),
          })),
        };
      }),
    })),
  })),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(async () => ({
    userData: {
      company_code: 'COMP-TEST',
      uid: 'user-qms-1',
      user_name: '김품질',
      role: 'staff',
    },
  })),
}));

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(async ({ prefix }) => `${prefix}-20260820-001`),
}));
// 이 파일은 동작 검증 — 권한은 있는 사용자(거부는 qmsRoutes.perm.test.ts)
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: vi.fn(async () => true), checkWritePermission: vi.fn(async () => true) }));

describe('Epic 2: QMS NCR to CAPA Escalation', () => {
  beforeEach(() => {
    for (const k of Object.keys(mockDbStore)) {
      delete mockDbStore[k];
    }
  });

  it('1. NCR 문서를 기반으로 8D CAPA 요구서가 자동 생성되고 NCR 상태가 CAPA_ESCALATED로 전이되어야 한다', async () => {
    mockDbStore['mock-doc-id'] = {
      ncr_number: 'NCR-202608-ABCDE',
      title: '외관 스크래치 치명적 결함',
      item: { matCode: 'MAT-P01', itemName: '플라스틱 케이스' },
      lot: { lotNumber: 'LOT-2026-001' },
      affected_qty: 250,
      stage: 'UNDER_REVIEW',
      notes: '사출 금형 마모로 인한 연속 스크래치 발생',
    };

    const req = new NextRequest('http://localhost/api/qms/ncrs/mock-doc-id/escalate-capa', {
      method: 'POST',
      body: JSON.stringify({
        d1_team: ['품질보증팀', '금형개발팀'],
        d3_containment: '해당 LOT 전량 창고 격리 및 금형 즉시 교체',
      }),
    });

    const res = await escalateCapa(req, { params: Promise.resolve({ id: 'mock-doc-id' }) });
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.capaNumber).toBe('CAPA-20260820-001');
    expect(data.capa.source).toBe('NCR_ESCALATION');
    expect(data.capa.ncr_id).toBe('mock-doc-id');
    expect(data.capa.item_code).toBe('MAT-P01');
    expect(data.capa.affected_qty).toBe(250);
    expect(data.capa.status).toBe('D1_TEAM_ASSIGNED');

    // NCR 문서 갱신 검증
    expect(mockDbStore['mock-doc-id'].stage).toBe('CAPA_ESCALATED');
    expect(mockDbStore['mock-doc-id'].capa_number).toBe('CAPA-20260820-001');
  });
});
