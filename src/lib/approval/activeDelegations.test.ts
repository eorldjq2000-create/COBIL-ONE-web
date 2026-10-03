import { describe, it, expect, beforeEach } from 'vitest';
import { getActiveDelegatorUids, getActiveProxyUids } from './activeDelegations';

describe('lib/approval/activeDelegations', () => {
  const company_code = 'COMP_A';
  let mockDelegationDocs: Array<{ id: string; data: () => Record<string, unknown> }>;

  const createMockDb = () => ({
    collection: (colName: string) => ({
      doc: (docId: string) => ({
        collection: (subName: string) => ({
          where: (f1: string, _o1: string, v1: unknown) => ({
            where: (f2: string, _o2: string, v2: unknown) => ({
              get: async () => ({
                docs: (colName === 'Companies' && docId === company_code && subName === 'ProxyDelegations')
                  ? mockDelegationDocs.filter((d) => d.data()[f1] === v1 && d.data()[f2] === v2)
                  : [],
              }),
            }),
          }),
        }),
      }),
    }),
  }) as unknown as FirebaseFirestore.Firestore;

  beforeEach(() => { mockDelegationDocs = []; });

  describe('getActiveDelegatorUids', () => {
    it('기간 안 활성 위임인 경우 delegator_uid 반환', async () => {
      mockDelegationDocs = [{
        id: 'del-1',
        data: () => ({ proxy_uid: 'proxy-1', delegator_uid: 'delegator-1', start_date: '2026-10-01', end_date: '2026-10-10', status: 'ACTIVE' }),
      }];
      const uids = await getActiveDelegatorUids(createMockDb(), company_code, 'proxy-1', '2026-10-04');
      expect(uids).toEqual(['delegator-1']);
    });

    it('기간 밖(시작일 이전 또는 종료일 이후) 위임은 제외', async () => {
      mockDelegationDocs = [
        { id: 'del-before', data: () => ({ proxy_uid: 'proxy-1', delegator_uid: 'del-f', start_date: '2026-10-10', end_date: '2026-10-20', status: 'ACTIVE' }) },
        { id: 'del-after', data: () => ({ proxy_uid: 'proxy-1', delegator_uid: 'del-p', start_date: '2026-09-01', end_date: '2026-09-30', status: 'ACTIVE' }) },
      ];
      const uids = await getActiveDelegatorUids(createMockDb(), company_code, 'proxy-1', '2026-10-04');
      expect(uids).toEqual([]);
    });

    it('status 가 REVOKED 인 경우 제외', async () => {
      mockDelegationDocs = [{
        id: 'del-revoked',
        data: () => ({ proxy_uid: 'proxy-1', delegator_uid: 'del-r', start_date: '2026-10-01', end_date: '2026-10-10', status: 'REVOKED' }),
      }];
      const uids = await getActiveDelegatorUids(createMockDb(), company_code, 'proxy-1', '2026-10-04');
      expect(uids).toEqual([]);
    });

    it('형식 오류(잘못된 날짜 포맷, 문자열 아님, 존재하지 않는 월/일)인 경우 제외', async () => {
      mockDelegationDocs = [
        { id: 'e1', data: () => ({ proxy_uid: 'proxy-1', delegator_uid: 'd1', start_date: '2026/10/01', end_date: '2026-10-10', status: 'ACTIVE' }) },
        { id: 'e2', data: () => ({ proxy_uid: 'proxy-1', delegator_uid: 'd2', start_date: '2026-10-01', end_date: 'invalid', status: 'ACTIVE' }) },
        { id: 'e3', data: () => ({ proxy_uid: 'proxy-1', delegator_uid: 'd3', start_date: '2026-13-01', end_date: '2026-10-10', status: 'ACTIVE' }) },
        { id: 'e4', data: () => ({ proxy_uid: 'proxy-1', delegator_uid: 'd4', start_date: 20261001, end_date: '2026-10-10', status: 'ACTIVE' }) },
      ];
      const uids = await getActiveDelegatorUids(createMockDb(), company_code, 'proxy-1', '2026-10-04');
      expect(uids).toEqual([]);
    });

    it('동일 위임자 중복 시 중복 제거(deduplication)', async () => {
      mockDelegationDocs = [
        { id: 'd1', data: () => ({ proxy_uid: 'proxy-1', delegator_uid: 'dup', start_date: '2026-10-01', end_date: '2026-10-10', status: 'ACTIVE' }) },
        { id: 'd2', data: () => ({ proxy_uid: 'proxy-1', delegator_uid: 'dup', start_date: '2026-10-02', end_date: '2026-10-08', status: 'ACTIVE' }) },
      ];
      const uids = await getActiveDelegatorUids(createMockDb(), company_code, 'proxy-1', '2026-10-04');
      expect(uids).toEqual(['dup']);
    });
  });

  describe('getActiveProxyUids', () => {
    it('기간 안 활성 위임인 경우 proxy_uid 반환', async () => {
      mockDelegationDocs = [{
        id: 'del-1',
        data: () => ({ delegator_uid: 'delegator-1', proxy_uid: 'proxy-1', start_date: '2026-10-01', end_date: '2026-10-10', status: 'ACTIVE' }),
      }];
      const uids = await getActiveProxyUids(createMockDb(), company_code, 'delegator-1', '2026-10-04');
      expect(uids).toEqual(['proxy-1']);
    });

    it('기간 밖 위임은 제외', async () => {
      mockDelegationDocs = [{
        id: 'del-out',
        data: () => ({ delegator_uid: 'delegator-1', proxy_uid: 'proxy-out', start_date: '2026-09-01', end_date: '2026-09-10', status: 'ACTIVE' }),
      }];
      const uids = await getActiveProxyUids(createMockDb(), company_code, 'delegator-1', '2026-10-04');
      expect(uids).toEqual([]);
    });

    it('REVOKED 및 형식 오류는 제외', async () => {
      mockDelegationDocs = [
        { id: 'r1', data: () => ({ delegator_uid: 'delegator-1', proxy_uid: 'p1', start_date: '2026-10-01', end_date: '2026-10-10', status: 'REVOKED' }) },
        { id: 'r2', data: () => ({ delegator_uid: 'delegator-1', proxy_uid: 'p2', start_date: 'not-valid', end_date: '2026-10-10', status: 'ACTIVE' }) },
      ];
      const uids = await getActiveProxyUids(createMockDb(), company_code, 'delegator-1', '2026-10-04');
      expect(uids).toEqual([]);
    });
  });
});
