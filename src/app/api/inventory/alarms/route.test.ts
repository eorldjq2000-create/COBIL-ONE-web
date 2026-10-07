import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

let writes: Array<{ type: string; id: string; data: any }>;
let commitCalls: number;

const mockBatch = {
  update: vi.fn((docRef: any, data: any) => {
    writes.push({ type: 'update', id: docRef.id, data });
  }),
  commit: vi.fn(async () => {
    commitCalls++;
  }),
};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn((company_code: string) => ({
        collection: vi.fn(() => ({
          doc: vi.fn((id: string) => ({ id, company_code })),
        })),
      })),
    })),
    batch: vi.fn(() => mockBatch),
  })),
}));

import { POST } from './route';

function makeRequest(body: any): NextRequest {
  return new NextRequest('http://localhost:3000/api/inventory/alarms', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

describe('POST /api/inventory/alarms', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    commitCalls = 0;
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP_A', user_name: '테스터' },
    });
  });

  it('인증 없음 → 401 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await POST(makeRequest({ action: 'read', alarmId: 'alm-1' }));
    expect(res.status).toBe(401);
    expect(commitCalls).toBe(0);
    expect(writes.length).toBe(0);
  });

  it('읽음 1건 (alarmId 문자열) → is_read: true 업데이트 1회', async () => {
    const res = await POST(makeRequest({ action: 'read', alarmId: 'alm-1' }));
    expect(res.status).toBe(200);
    expect(commitCalls).toBe(1);
    expect(writes).toEqual([{ type: 'update', id: 'alm-1', data: { is_read: true } }]);
  });

  it('닫기 (alarmId 문자열) → is_alarm: false 업데이트 1회', async () => {
    const res = await POST(makeRequest({ action: 'dismiss', alarmId: 'alm-1' }));
    expect(res.status).toBe(200);
    expect(commitCalls).toBe(1);
    expect(writes).toEqual([{ type: 'update', id: 'alm-1', data: { is_alarm: false } }]);
  });

  it('전체 정리 (alarms 배열) → is_alarm: false, is_read: true 일괄 업데이트', async () => {
    const res = await POST(makeRequest({ action: 'clearAll', alarms: ['alm-1', 'alm-2'] }));
    expect(res.status).toBe(200);
    expect(commitCalls).toBe(1);
    expect(writes).toEqual([
      { type: 'update', id: 'alm-1', data: { is_alarm: false, is_read: true } },
      { type: 'update', id: 'alm-2', data: { is_alarm: false, is_read: true } },
    ]);
  });

  it('ID 배열이 null인 경우 → 400 및 쓰기 0회', async () => {
    const res = await POST(makeRequest({ action: 'clearAll', alarms: null }));
    expect(res.status).toBe(400);
    expect(commitCalls).toBe(0);
    expect(writes.length).toBe(0);
  });

  it('ID 배열이 빈 배열([])인 경우 → 400 및 쓰기 0회', async () => {
    const res = await POST(makeRequest({ action: 'clearAll', alarms: [] }));
    expect(res.status).toBe(400);
    expect(commitCalls).toBe(0);
    expect(writes.length).toBe(0);
  });

  it('ID 배열에 숫자가 포함된 경우 → 400 및 쓰기 0회', async () => {
    const res = await POST(makeRequest({ action: 'clearAll', alarms: [123] }));
    expect(res.status).toBe(400);
    expect(commitCalls).toBe(0);
    expect(writes.length).toBe(0);
  });

  it('501건 초과 요청 시 → 400 및 쓰기 0회 (배치 한도)', async () => {
    const overflowIds = Array.from({ length: 501 }, (_, i) => `alm-${i}`);
    const res = await POST(makeRequest({ action: 'clearAll', alarms: overflowIds }));
    expect(res.status).toBe(400);
    expect(commitCalls).toBe(0);
    expect(writes.length).toBe(0);
  });
});
