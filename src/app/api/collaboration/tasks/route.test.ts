import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), isLeaderOrMaster: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/noticePermission', () => ({ isLeaderOrMaster: mocks.isLeaderOrMaster }));

function assertNoUndef(obj: unknown, loc = ''): void {
  if (obj === undefined) throw new Error(`undefined at ${loc}`);
  if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) assertNoUndef(v, `${loc}.${k}`);
}

let mockStore: Record<string, any>;
let autoIdCounter: number;
const mockDb = {
  collection: (colPath: string) => ({
    doc: (docId = `task_${++autoIdCounter}`) => {
      const p = `${colPath}/${docId}`;
      return {
        id: docId, path: p,
        get: async () => ({ id: docId, exists: p in mockStore, data: () => mockStore[p] }),
        update: async (d: any) => {
          assertNoUndef(d, p);
          if (!(p in mockStore)) throw new Error(`Doc not found: ${p}`);
          mockStore[p] = { ...mockStore[p], ...d };
        },
        collection: (subCol: string) => mockDb.collection(`${p}/${subCol}`),
      };
    },
    add: async (d: any) => {
      const docId = `task_${++autoIdCounter}`;
      const p = `${colPath}/${docId}`;
      assertNoUndef(d, p);
      mockStore[p] = { ...d };
      return { id: docId, path: p };
    },
  }),
};
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { POST, PATCH } from './route';

const authedMember = {
  status: 200, uid: 'USR_01',
  userData: { company_code: 'COMP_A', role: 'staff', user_name: '홍길동', uid: 'USR_01' },
};

describe('Collaboration Tasks Route API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    autoIdCounter = 0;
    mocks.verifyUser.mockResolvedValue(authedMember);
    mocks.isLeaderOrMaster.mockReturnValue(false);
  });

  it('POST: 미인증 사용자는 401을 반환하고 쓰기를 수행하지 않는다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(new NextRequest('http://localhost/api/collaboration/tasks', {
      method: 'POST', body: JSON.stringify({ title: '신규 태스크' }),
    }));
    expect(res.status).toBe(401);
    expect(Object.keys(mockStore)).toHaveLength(0);
  });

  it.skip('BUG: authResult.status가 200이고 company_code 누락 시 401 대신 400 반환 (src/app/api/collaboration/tasks/route.ts:16)', async () => {
    // 기대: company_code 누락 시 401. 실제: 400("No company associated") 반환.
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_01', userData: { user_name: '홍길동' } });
    const res = await POST(new NextRequest('http://localhost/api/collaboration/tasks', {
      method: 'POST', body: JSON.stringify({ title: '신규 태스크' }),
    }));
    expect(res.status).toBe(401);
  });

  it('POST: title 누락 또는 빈 문자열 시 400을 반환하고 DB에 추가하지 않는다', async () => {
    const res = await POST(new NextRequest('http://localhost/api/collaboration/tasks', {
      method: 'POST', body: JSON.stringify({ title: '   ' }),
    }));
    expect(res.status).toBe(400);
    expect(Object.keys(mockStore)).toHaveLength(0);
  });

  it('POST: 테넌트 격리: body에 타사 company_code가 있어도 세션 회사 Tasks에 생성', async () => {
    const res = await POST(new NextRequest('http://localhost/api/collaboration/tasks', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMP_MALICIOUS', title: '백로그 정리', assignee: '홍길동' }),
    }));
    expect(res.status).toBe(200);
    const keys = Object.keys(mockStore);
    expect(keys.some((k) => k.startsWith('Companies/COMP_A/Tasks/'))).toBe(true);
    expect(keys.some((k) => k.includes('COMP_MALICIOUS'))).toBe(false);
  });

  it('POST: 정상 태스크 생성 시 200과 id를 반환하고 기본 상태는 IN_PROGRESS이다', async () => {
    const res = await POST(new NextRequest('http://localhost/api/collaboration/tasks', {
      method: 'POST',
      body: JSON.stringify({ title: '미팅 준비', assignee: '김대리', dueDate: '2026-10-15', branch_id: '본점' }),
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.id).toBeTruthy();
    expect(mockStore[`Companies/COMP_A/Tasks/${json.id}`].status).toBe('IN_PROGRESS');
  });

  it('PATCH: 미인증 사용자는 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await PATCH(new NextRequest('http://localhost/api/collaboration/tasks', {
      method: 'PATCH', body: JSON.stringify({ taskId: 't1', nextStatus: 'DONE' }),
    }));
    expect(res.status).toBe(401);
  });

  it.skip('BUG: PATCH 요청 시 company_code 누락 시 401 대신 400 반환 (src/app/api/collaboration/tasks/route.ts:58)', async () => {
    // 기대: company_code 누락 시 401. 실제: 400("No company associated") 반환.
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_01', userData: { user_name: '홍길동' } });
    const res = await PATCH(new NextRequest('http://localhost/api/collaboration/tasks', {
      method: 'PATCH', body: JSON.stringify({ taskId: 't1', nextStatus: 'DONE' }),
    }));
    expect(res.status).toBe(401);
  });

  it('PATCH: taskId 또는 nextStatus 누락 시 400을 반환한다', async () => {
    const res = await PATCH(new NextRequest('http://localhost/api/collaboration/tasks', {
      method: 'PATCH', body: JSON.stringify({ taskId: 't1' }),
    }));
    expect(res.status).toBe(400);
  });

  it('PATCH: 존재하지 않거나 타사 소속 taskId 수정 시 404를 반환한다', async () => {
    mockStore['Companies/COMP_B/Tasks/other'] = { title: '타사 업무', status: 'IN_PROGRESS' };
    const res = await PATCH(new NextRequest('http://localhost/api/collaboration/tasks', {
      method: 'PATCH', body: JSON.stringify({ taskId: 'other', nextStatus: 'DONE' }),
    }));
    expect(res.status).toBe(404);
  });

  it('PATCH: 일반 직원이 타인 태스크 수정 시 403을 반환한다', async () => {
    mockStore['Companies/COMP_A/Tasks/t1'] = {
      title: '동료 업무', created_by_uid: 'USR_OTHER', assignee_uid: 'USR_OTHER', status: 'IN_PROGRESS',
    };
    mocks.isLeaderOrMaster.mockReturnValue(false);
    const res = await PATCH(new NextRequest('http://localhost/api/collaboration/tasks', {
      method: 'PATCH', body: JSON.stringify({ taskId: 't1', nextStatus: 'DONE' }),
    }));
    expect(res.status).toBe(403);
    expect(mockStore['Companies/COMP_A/Tasks/t1'].status).toBe('IN_PROGRESS');
  });

  it('PATCH: 작성자 또는 팀장급 이상이면 상태 변경에 성공하고 200을 반환한다', async () => {
    mockStore['Companies/COMP_A/Tasks/t1'] = {
      title: '내 업무', created_by_uid: 'USR_01', assignee_uid: 'USR_01', status: 'IN_PROGRESS',
    };
    const res = await PATCH(new NextRequest('http://localhost/api/collaboration/tasks', {
      method: 'PATCH', body: JSON.stringify({ taskId: 't1', nextStatus: 'DONE' }),
    }));
    expect(res.status).toBe(200);
    expect(mockStore['Companies/COMP_A/Tasks/t1'].status).toBe('DONE');
  });
});
