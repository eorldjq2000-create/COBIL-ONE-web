import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockSet = vi.fn();
const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP'),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: mocks.serverTimestamp },
}));

import { GET, POST } from './route';

describe('HR Evaluations API (/api/hr/evaluations)', () => {
  let usersStore: Map<string, Record<string, unknown>>;
  let evalsStore: Map<string, Record<string, unknown>>;
  let hrEvalsReadCount: number;

  beforeEach(() => {
    vi.clearAllMocks();
    usersStore = new Map();
    evalsStore = new Map();
    hrEvalsReadCount = 0;

    usersStore.set('u-1', { company_code: 'COMP_A', user_name: '김철수', rank: '과장', is_approved: true });
    usersStore.set('u-2', { company_code: 'COMP_A', user_name: '이영희', rank: '대리', is_approved: true });
    usersStore.set('u-other', { company_code: 'COMP_OTHER', user_name: '박타사', rank: '사원', is_approved: true });

    evalsStore.set('u-1', {
      achievementScore: 45,
      competencyScore: 40,
      evaluatorType: 'MANAGER',
      evaluatorName: '박이사',
      updated_at: '2026-10-04T00:00:00.000Z',
    });

    mocks.getAdminDb.mockReturnValue({
      collection: (coll: string) => ({
        doc: (id: string) => ({
          exists: usersStore.has(id),
          id,
          data: () => usersStore.get(id),
          get: vi.fn(async () => ({ exists: usersStore.has(id), id, data: () => usersStore.get(id) })),
          collection: () => ({
            get: vi.fn(async () => {
              hrEvalsReadCount++;
              return { docs: Array.from(evalsStore.entries()).map(([k, d]) => ({ id: k, data: () => d })) };
            }),
            doc: (docId: string) => ({
              set: vi.fn(async (data: unknown, opts: unknown) => {
                mockSet(docId, data, opts);
              }),
            }),
          }),
        }),
        where: (f: string, _op: string, v: unknown) => ({
          get: vi.fn(async () => ({
            docs: Array.from(usersStore.entries()).filter(([_, d]) => d[f] === v).map(([id, d]) => ({ id, data: () => d })),
          })),
        }),
      }),
    });
  });

  describe('Permission guard (canReadHrEvaluations)', () => {
    it('권한 없음 → 403·HrEvaluations 읽기 0 (GET)', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'staff-uid',
        userData: { company_code: 'COMP_A', role: 'staff', rank: '사원' },
      });
      const req = new NextRequest('http://localhost/api/hr/evaluations');
      const res = await GET(req);
      expect(res.status).toBe(403);
      expect(hrEvalsReadCount).toBe(0);
    });

    it('권한 없음 → 403·HrEvaluations 쓰기 0 (POST)', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'staff-uid',
        userData: { company_code: 'COMP_A', role: 'staff', rank: '사원' },
      });
      const req = new NextRequest('http://localhost/api/hr/evaluations', {
        method: 'POST',
        body: JSON.stringify({ workerUid: 'u-1', achievementScore: 30, competencyScore: 30, evaluatorType: 'MANAGER' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(403);
      expect(mockSet).not.toHaveBeenCalled();
    });
  });

  describe('Validation & Edge cases (POST)', () => {
    beforeEach(() => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'dir-uid',
        userData: { company_code: 'COMP_A', role: 'staff', rank: '이사', user_name: '박이사' },
      });
    });

    it('다른 회사 workerUid → 404·쓰기 0', async () => {
      const req = new NextRequest('http://localhost/api/hr/evaluations', {
        method: 'POST',
        body: JSON.stringify({ workerUid: 'u-other', achievementScore: 30, competencyScore: 30, evaluatorType: 'MANAGER' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(404);
      expect(mockSet).not.toHaveBeenCalled();
    });

    it.each([51, -1, 4.5, 'abc'])('점수 %s → 400·쓰기 0', async (invalidScore) => {
      const req = new NextRequest('http://localhost/api/hr/evaluations', {
        method: 'POST',
        body: JSON.stringify({ workerUid: 'u-1', achievementScore: invalidScore, competencyScore: 40, evaluatorType: 'MANAGER' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
      expect(mockSet).not.toHaveBeenCalled();
    });

    it('정상 → set 인자 정확(merge, doc id = workerUid)', async () => {
      const req = new NextRequest('http://localhost/api/hr/evaluations', {
        method: 'POST',
        body: JSON.stringify({ workerUid: 'u-1', achievementScore: 48, competencyScore: 42, evaluatorType: 'MANAGER' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json).toEqual({ success: true });
      expect(mockSet).toHaveBeenCalledWith(
        'u-1',
        {
          workerName: '김철수',
          rank: '과장',
          achievementScore: 48,
          competencyScore: 42,
          evaluatorType: 'MANAGER',
          evaluatorName: '박이사',
          updated_at: 'MOCK_TIMESTAMP',
          updated_by: 'dir-uid',
        },
        { merge: true }
      );
    });
  });

  describe('Listing evaluations (GET)', () => {
    it('GET 은 평가 없는 직원 점수 null 포함', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'dir-uid',
        userData: { company_code: 'COMP_A', role: 'master', rank: '대표', user_name: '대표자' },
      });
      const req = new NextRequest('http://localhost/api/hr/evaluations');
      const res = await GET(req);
      expect(res.status).toBe(200);
      const json = (await res.json()) as { items: Array<Record<string, unknown>> };
      expect(json.items).toHaveLength(2);
      expect(json.items.find((i) => i.workerUid === 'u-1')).toEqual({
        workerUid: 'u-1',
        workerName: '김철수',
        rank: '과장',
        achievementScore: 45,
        competencyScore: 40,
        evaluatorType: 'MANAGER',
        evaluatorName: '박이사',
        updated_at: '2026-10-04T00:00:00.000Z',
      });
      expect(json.items.find((i) => i.workerUid === 'u-2')).toEqual({
        workerUid: 'u-2',
        workerName: '이영희',
        rank: '대리',
        achievementScore: null,
        competencyScore: null,
        evaluatorType: null,
        evaluatorName: null,
        updated_at: null,
      });
    });
  });
});
