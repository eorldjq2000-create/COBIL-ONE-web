import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  qmsDenied: vi.fn(),
  generateDocNumber: vi.fn(),
  txGet: vi.fn(),
  txUpdate: vi.fn(),
  txSet: vi.fn(),
  runTransaction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/qms/qmsPermission', () => ({ qmsDenied: mocks.qmsDenied }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn((docId?: string) => ({
        id: docId || 'mock-company-doc',
        collection: vi.fn(() => ({
          doc: vi.fn((subId?: string) => ({
            id: subId || 'mock-sub-doc',
          })),
        })),
      })),
    })),
    runTransaction: mocks.runTransaction,
  })),
}));

import { PATCH } from './route';
import { POST as escalateCapa } from '../ncrs/[id]/escalate-capa/route';

describe('QC1 CAPA API & Escalate Guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-qc1',
      userData: {
        uid: 'user-qc1',
        role: 'manager',
        company_code: 'COMP-QC1',
        user_name: '품질담당',
      },
    });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.qmsDenied.mockResolvedValue(null);
    mocks.generateDocNumber.mockResolvedValue('CAPA-202610-9999');
    mocks.runTransaction.mockImplementation(async (cb: (tx: any) => Promise<any>) =>
      cb({
        get: mocks.txGet,
        update: mocks.txUpdate,
        set: mocks.txSet,
      })
    );
  });

  describe('PATCH /api/qms/capas - 8D 필드 격리 및 유효성 검증', () => {
    it('eightDUpdates에 stage, company_code를 섞어 보내도 문서 update에 포함되지 않는다', async () => {
      mocks.txGet.mockResolvedValue({
        exists: true,
        data: () => ({ stage: 'ISSUED', title: '기존 CAPA', company_code: 'COMP-QC1' }),
      });

      const res = await PATCH(
        new NextRequest('http://localhost/api/qms/capas', {
          method: 'PATCH',
          body: JSON.stringify({
            capaId: 'capa-target-1',
            eightDUpdates: {
              stage: 'CLOSED',
              company_code: 'HACKED_CORP',
              created_by: 'attacker',
              d3_containment: '정상 봉쇄 조치',
            },
          }),
        })
      );

      expect(res.status).toBe(200);
      expect(mocks.txUpdate).toHaveBeenCalledTimes(1);
      const updatePayload = mocks.txUpdate.mock.calls[0][1];
      expect(updatePayload.d3_containment).toBe('정상 봉쇄 조치');
      expect(updatePayload.stage).toBeUndefined();
      expect(updatePayload.company_code).toBeUndefined();
      expect(updatePayload.created_by).toBeUndefined();
    });

    it('허용된 8D 키는 정상적으로 update에 반영된다', async () => {
      mocks.txGet.mockResolvedValue({
        exists: true,
        data: () => ({ stage: 'ISSUED', title: '기존 CAPA' }),
      });

      const res = await PATCH(
        new NextRequest('http://localhost/api/qms/capas', {
          method: 'PATCH',
          body: JSON.stringify({
            capaId: 'capa-target-2',
            eightDUpdates: {
              d1_team: ['팀A', '팀B'],
              d2_problem: '수정된 문제점',
              d5_corrective_action: '시정 조치 계획',
            },
          }),
        })
      );

      expect(res.status).toBe(200);
      expect(mocks.txUpdate).toHaveBeenCalledTimes(1);
      const updatePayload = mocks.txUpdate.mock.calls[0][1];
      expect(updatePayload.d1_team).toEqual(['팀A', '팀B']);
      expect(updatePayload.d2_problem).toBe('수정된 문제점');
      expect(updatePayload.d5_corrective_action).toBe('시정 조치 계획');
    });

    it('d2_problem이 숫자인 경우 400 반환 및 update 0회', async () => {
      const res = await PATCH(
        new NextRequest('http://localhost/api/qms/capas', {
          method: 'PATCH',
          body: JSON.stringify({
            capaId: 'capa-target-3',
            eightDUpdates: {
              d2_problem: 12345,
            },
          }),
        })
      );

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe('INVALID_8D_FIELD');
      expect(mocks.txUpdate).toHaveBeenCalledTimes(0);
    });

    it('d1_team이 배열이 아닌 문자열인 경우 400 반환', async () => {
      const res = await PATCH(
        new NextRequest('http://localhost/api/qms/capas', {
          method: 'PATCH',
          body: JSON.stringify({
            capaId: 'capa-target-4',
            eightDUpdates: {
              d1_team: '품질팀 단일 문자열',
            },
          }),
        })
      );

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe('INVALID_8D_FIELD');
      expect(mocks.txUpdate).toHaveBeenCalledTimes(0);
    });
  });

  describe('POST /api/qms/ncrs/[id]/escalate-capa - 지어낸 기본값 제거', () => {
    it('body에 d1_team, d3_containment가 없으면 저장 값이 []와 빈 문자열이다', async () => {
      mocks.txGet.mockResolvedValue({
        exists: true,
        data: () => ({
          ncr_number: 'NCR-202610-001',
          stage: 'UNDER_REVIEW',
          title: '불량 발생',
          affected_qty: 5,
          item: { itemName: '테스트 부품', matCode: 'MAT-01' },
          lot: { lotNumber: 'LOT-999' },
          notes: '치수 이상',
        }),
      });

      const res = await escalateCapa(
        new NextRequest('http://localhost/api/qms/ncrs/ncr-1/escalate-capa', {
          method: 'POST',
          body: JSON.stringify({}),
        }),
        { params: Promise.resolve({ id: 'ncr-1' }) }
      );

      expect(res.status).toBe(201);
      expect(mocks.txSet).toHaveBeenCalledTimes(1);
      const capaRecord = mocks.txSet.mock.calls[0][1];
      expect(capaRecord.d1_team).toEqual([]);
      expect(capaRecord.d3_containment).toBe('');
      expect(capaRecord.d1_team).not.toContain('품질보증팀');
      expect(capaRecord.d3_containment).not.toContain('출고 보류');
    });
  });
});
