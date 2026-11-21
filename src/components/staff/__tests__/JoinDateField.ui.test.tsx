import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

const companyId = '11111111-1111-4111-8111-111111111111';
const branchId = '22222222-2222-4222-8222-222222222222';
const employeeId = '44444444-4444-4444-8444-444444444444';
const legacyFetch = vi.hoisted(() => vi.fn());

vi.mock('@/contexts/AuthContext', async () => ({
  RankWeight: (await import('@/constants/rankWeight')).RankWeight,
  useAuth: () => ({ appUser: { uid: 'hr-viewer', role: 'staff', rank: '사원', branch: '본사' } }),
}));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (value: string) => value }) }));
vi.mock('@/lib/apiClient', () => ({ useApiClient: () => legacyFetch }));
vi.mock('@/hooks/hr/useHrScope', () => ({
  useHrScope: () => ({ context: { companyId, branchId, enabled: true }, memberId: 'member-1', loading: false, error: null }),
}));
vi.mock('@/lib/v2/auth', () => ({
  getAccessToken: async () => 'v2-test-token',
  getAccessSession: async () => ({ user_id: 'hr-viewer', token: 'v2-test-token', expires_at: Date.now() + 3600000 }),
  assertCurrentSession: async () => undefined,
  refreshAccessSession: async () => ({ user_id: 'hr-viewer', token: 'v2-test-token', expires_at: Date.now() + 3600000 }),
  expireAccessSession: async (_session: unknown, cb?: () => void) => { cb?.(); },
  signOut: async () => undefined,
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { JoinDateField } from '../JoinDateField';

const bucket = { policy_id: companyId, allocated_hours: 0, adjusted_hours: 0, used_hours: 0, pending_hours: 0,
  balance_hours: 0, available_hours: 0, period_start: null, period_end: null };
const balance = (over: Record<string, unknown> = {}) => ({
  employee_id: employeeId, as_of: '2026-11-21', today: '2026-11-21', mode: 'HIRE_DATE', hired_on: '2024-03-02',
  last_day: null, last_day_source: null, contract_expired: false, mismatch: false,
  monthly: { ...bucket, available_hours: 4 }, annual: { ...bucket, available_hours: 120 }, grants: [], ...over,
});
const stubFetch = (status: number, body: unknown) => {
  const fetcher = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); legacyFetch.mockReset(); });

it('PG 잔여 API 를 직원 id 로 한 번 부르고 입사일과 연차·월차 잔여 합계를 보인다, 옛 잔여 경로는 부르지 않는다', async () => {
  const fetcher = stubFetch(200, balance());
  render(<JoinDateField targetUser={{ uid: employeeId, branch: '본사' }} />);
  expect(await screen.findByText('2024-03-02')).toBeTruthy();
  expect(screen.getByText(/현재 잔여 연차 15일 4시간/)).toBeTruthy();
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('/api/v2/hr/leave-balance?employee_id=' + employeeId);
  const headers = new Headers(init.headers);
  expect(headers.get('x-company-id')).toBe(companyId);
  expect(headers.get('x-branch-id')).toBe(branchId);
  expect(legacyFetch).not.toHaveBeenCalled();
});

it('월차만 있으면 월차 잔여만 더한다', async () => {
  stubFetch(200, balance({ annual: null, monthly: { ...bucket, available_hours: 8 } }));
  render(<JoinDateField targetUser={{ uid: employeeId, branch: '본사' }} />);
  expect(await screen.findByText(/현재 잔여 연차 1일/)).toBeTruthy();
});

it.each([
  ['연차 방식 OFF', { mode: 'OFF', annual: null, monthly: null }],
  ['정책 미설정(두 칸 모두 null)', { mode: 'HIRE_DATE', annual: null, monthly: null }],
])('%s 이면 0일 대신 자동계산 꺼짐을 보인다', async (_name, over) => {
  stubFetch(200, balance(over));
  render(<JoinDateField targetUser={{ uid: employeeId, branch: '본사' }} />);
  expect(await screen.findByText(/연차 자동계산 꺼짐/)).toBeTruthy();
  expect(screen.queryByText(/현재 잔여 연차/)).toBeNull();
});

it('잔여 API 가 실패하면(404) 미입력으로 두고 옛 경로로 되돌아가지 않는다', async () => {
  const fetcher = stubFetch(404, { error: { code: 'NOT_FOUND' } });
  render(<JoinDateField targetUser={{ uid: employeeId, branch: '본사' }} />);
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  expect(screen.getByText('미입력')).toBeTruthy();
  expect(legacyFetch).not.toHaveBeenCalled();
});
