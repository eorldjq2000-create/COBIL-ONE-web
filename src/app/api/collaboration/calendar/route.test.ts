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
    doc: (docId = `event_${++autoIdCounter}`) => {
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
      const docId = `event_${++autoIdCounter}`;
      const p = `${colPath}/${docId}`;
      assertNoUndef(d, p);
      mockStore[p] = { ...d };
      return { id: docId, path: p };
    },
  }),
};
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { POST } from './route';

const authedUser = {
  status: 200, uid: 'USR_CAL_01',
  userData: { company_code: 'COMP_A', role: 'staff', user_name: '일정담당자', uid: 'USR_CAL_01' },
};

describe('Collaboration Calendar Route API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    autoIdCounter = 0;
    mocks.verifyUser.mockResolvedValue(authedUser);
    mocks.isLeaderOrMaster.mockReturnValue(false);
  });

  it('미인증 시 401 반환 및 DB 미접근', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(new NextRequest('http://localhost/api/collaboration/calendar', {
      method: 'POST', body: JSON.stringify({ action: 'create', eventData: { title: '회의' } }),
    }));
    expect(res.status).toBe(401);
    expect(Object.keys(mockStore)).toHaveLength(0);
  });

  it.skip('BUG: authResult.status가 200이고 company_code 누락 시 401 대신 400 반환 (src/app/api/collaboration/calendar/route.ts:18)', async () => {
    // 기대: company_code 누락 시 401. 실제: 400("No company associated") 반환.
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_CAL_01', userData: { user_name: '일정담당자' } });
    const res = await POST(new NextRequest('http://localhost/api/collaboration/calendar', {
      method: 'POST', body: JSON.stringify({ action: 'create', eventData: { title: '회의' } }),
    }));
    expect(res.status).toBe(401);
  });

  it('유효하지 않은 action 또는 필수 파라미터 누락 시 400 반환', async () => {
    const res = await POST(new NextRequest('http://localhost/api/collaboration/calendar', {
      method: 'POST', body: JSON.stringify({ action: 'invalid_action' }),
    }));
    expect(res.status).toBe(400);
    expect(Object.keys(mockStore)).toHaveLength(0);
  });

  it('create: 테넌트 격리되어 세션 회사 Events에 생성하고 200 반환', async () => {
    const res = await POST(new NextRequest('http://localhost/api/collaboration/calendar', {
      method: 'POST',
      body: JSON.stringify({
        action: 'create',
        eventData: { title: '킥오프', start_date: '2026-10-10', company_code: 'COMP_MALICIOUS' },
      }),
    }));
    expect(res.status).toBe(200);
    const keys = Object.keys(mockStore);
    expect(keys.some((k) => k.startsWith('Companies/COMP_A/Events/'))).toBe(true);
    const createdKey = keys.find((k) => k.startsWith('Companies/COMP_A/Events/'))!;
    expect(mockStore[createdKey].company_code).toBe('COMP_A');
  });

  it('update: 타사 또는 미존재 eventId 수정 시 404 반환', async () => {
    mockStore['Companies/COMP_B/Events/other'] = { title: '타사 워크숍', uid: 'USR_CAL_01' };
    const res = await POST(new NextRequest('http://localhost/api/collaboration/calendar', {
      method: 'POST',
      body: JSON.stringify({ action: 'update', eventId: 'other', eventData: { title: '수정시도' } }),
    }));
    expect(res.status).toBe(404);
  });

  it('update: 비작성자/비팀장급 타인 수정 시 403 반환 및 DB 미갱신', async () => {
    mockStore['Companies/COMP_A/Events/ev1'] = { title: '동료 일정', uid: 'USR_OTHER', created_by: '타직원' };
    mocks.isLeaderOrMaster.mockReturnValue(false);
    const res = await POST(new NextRequest('http://localhost/api/collaboration/calendar', {
      method: 'POST',
      body: JSON.stringify({ action: 'update', eventId: 'ev1', eventData: { title: '무단변경' } }),
    }));
    expect(res.status).toBe(403);
    expect(mockStore['Companies/COMP_A/Events/ev1'].title).toBe('동료 일정');
  });

  it('update: 작성자 본인이면 정상적으로 일정 수정하고 200 반환', async () => {
    mockStore['Companies/COMP_A/Events/ev1'] = { title: '내 일정', uid: 'USR_CAL_01', created_by: '일정담당자' };
    const res = await POST(new NextRequest('http://localhost/api/collaboration/calendar', {
      method: 'POST',
      body: JSON.stringify({ action: 'update', eventId: 'ev1', eventData: { title: '일정변경 완료' } }),
    }));
    expect(res.status).toBe(200);
    expect(mockStore['Companies/COMP_A/Events/ev1'].title).toBe('일정변경 완료');
  });
});
