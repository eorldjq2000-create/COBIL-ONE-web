import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  runSerialBackfill: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/inventory/serials/backfillSerials', () => ({ runSerialBackfill: mocks.runSerialBackfill }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: {} }));

import { POST } from './route';

describe('POST /api/inventory/serials/backfill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('master 역할이 아닌 경우 403을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', role: 'admin' },
      uid: 'user1',
    });

    const res = await POST(new NextRequest('http://localhost:3000/api/inventory/serials/backfill', { method: 'POST' }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('FORBIDDEN');
  });

  it('master 역할인 경우 백필을 정상 실행하고 200을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', role: 'master' },
      uid: 'master1',
    });
    mocks.runSerialBackfill.mockResolvedValue({
      totalScanned: 10,
      created: 8,
      skipped: 2,
    });

    const res = await POST(new NextRequest('http://localhost:3000/api/inventory/serials/backfill', { method: 'POST' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.totalScanned).toBe(10);
    expect(body.created).toBe(8);
  });
});
