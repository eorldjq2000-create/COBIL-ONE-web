import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  executeWormRollback: vi.fn().mockResolvedValue({ success: true, restored: true }),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/audit/wormRollbackEngine', () => ({
  executeWormRollback: mocks.executeWormRollback,
}));

import { POST } from './route';

describe('D-15 P3 rollback route path guard tests (#51, #52)', () => {
  const cc = 'COMP_XYZ';

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: {
        company_code: cc,
        uid: 'master-1',
        user_name: '관리자',
        role: 'master',
      },
    });
  });

  const makeReq = (docPath: string) =>
    new NextRequest('http://localhost:3000/api/audit/worm/rollback', {
      method: 'POST',
      body: JSON.stringify({
        docPath,
        targetEventId: 'event-1',
      }),
    });

  it('#51-1 docPath `Companies/OTHER_${cc}/x` → 403 및 쓰기(rollback 실행) 0회', async () => {
    const res = await POST(makeReq(`Companies/OTHER_${cc}/x`));
    expect(res.status).toBe(403);
    expect(mocks.executeWormRollback).toHaveBeenCalledTimes(0);
  });

  it('#51-2 docPath `Users/${cc}` → 403 및 쓰기 0회', async () => {
    const res = await POST(makeReq(`Users/${cc}`));
    expect(res.status).toBe(403);
    expect(mocks.executeWormRollback).toHaveBeenCalledTimes(0);
  });

  it('#51-3 docPath `Companies/${cc}X/a` → 403 및 쓰기 0회', async () => {
    const res = await POST(makeReq(`Companies/${cc}X/a`));
    expect(res.status).toBe(403);
    expect(mocks.executeWormRollback).toHaveBeenCalledTimes(0);
  });

  it('#51-4 docPath `Companies/${cc}/../OTHER/a` → 400 및 쓰기 0회', async () => {
    const res = await POST(makeReq(`Companies/${cc}/../OTHER/a`));
    expect(res.status).toBe(400);
    expect(mocks.executeWormRollback).toHaveBeenCalledTimes(0);
  });

  it('#51-5 docPath `Companies/${cc}//Items/1` (슬래시 중복) → 400 및 쓰기 0회', async () => {
    const res = await POST(makeReq(`Companies/${cc}//Items/1`));
    expect(res.status).toBe(400);
    expect(mocks.executeWormRollback).toHaveBeenCalledTimes(0);
  });

  it('#52 docPath `Companies/${cc}/Items/1` → 기존 흐름 정상 진행', async () => {
    const validPath = `Companies/${cc}/Items/1`;
    const res = await POST(makeReq(validPath));
    expect(res.status).toBe(200);
    expect(mocks.executeWormRollback).toHaveBeenCalledTimes(1);
    expect(mocks.executeWormRollback).toHaveBeenCalledWith(
      expect.objectContaining({
        company_code: cc,
        docPath: validPath,
        targetEventId: 'event-1',
      })
    );
  });
});
