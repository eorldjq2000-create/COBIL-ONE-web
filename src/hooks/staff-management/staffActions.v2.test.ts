import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { changeRankAction, changeWorkTypeAction } from './staffActions';
import type { StaffUser } from './types';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('staffActions.v2 (changeRankAction, changeWorkTypeAction)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const callApi = vi.fn();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset().mockImplementation(async () => jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    callApi.mockReset();
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.error).mockReset();
  });

  afterEach(() => {
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('A1: changeRankAction calls v2 profile endpoint with PATCH, x-company-id, Idempotency-Key, and rank body', async () => {
    const user = { uid: 'emp-1', user_name: '김' } as StaffUser;
    await changeRankAction(callApi, user, '과장', { role: 'master' }, 'company-a');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('/api/v2/hr/employees/emp-1/profile');
    expect(init?.method).toBe('PATCH');

    const headers = new Headers(init?.headers);
    expect(headers.get('x-company-id')).toBe('company-a');
    expect(headers.get('Idempotency-Key')).toBeTruthy();
    expect(JSON.parse(init?.body as string)).toEqual({ rank: '과장' });

    expect(callApi).toHaveBeenCalledTimes(0);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('A2: fetch 403 triggers toast.error("직급 변경 실패") and no callApi', async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse({ error: { code: 'FORBIDDEN', message: 'Forbidden' } }, 403)
    );
    const user = { uid: 'emp-1', user_name: '김' } as StaffUser;
    await changeRankAction(callApi, user, '과장', { role: 'master' }, 'company-a');

    expect(toast.error).toHaveBeenCalledWith('직급 변경 실패');
    expect(callApi).toHaveBeenCalledTimes(0);
  });

  it('A3: changeWorkTypeAction calls v2 profile endpoint with work_type body', async () => {
    const user = { uid: 'emp-1', user_name: '김' } as StaffUser;
    await changeWorkTypeAction(callApi, user, '프리랜서', 'company-a');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('/api/v2/hr/employees/emp-1/profile');
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(init?.body as string)).toEqual({ work_type: '프리랜서' });

    expect(callApi).toHaveBeenCalledTimes(0);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('A4: changeRankAction rejects higher rank with toast.error and makes no fetch', async () => {
    const user = { uid: 'emp-1', user_name: '김' } as StaffUser;
    await changeRankAction(callApi, user, '과장', { role: 'staff', rank: '대리' }, 'company-a');

    expect(fetchMock).toHaveBeenCalledTimes(0);
    expect(callApi).toHaveBeenCalledTimes(0);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith('본인과 같거나 높은 직급으로는 승급 변경 권한이 없습니다.');
  });
});
