import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';

const companyId = '11111111-1111-4111-8111-111111111111';
const branchId = '22222222-2222-4222-8222-222222222222';
const employeeId = '44444444-4444-4444-8444-444444444444';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (value: string) => value }) }));
vi.mock('@/hooks/hr/useHrScope', () => ({
  useHrScope: () => ({ context: { companyId, branchId, enabled: true }, memberId: 'member-1', loading: false, error: null }),
}));
vi.mock('@/lib/v2/auth', () => ({
  getAccessToken: async () => 'v2-test-token',
  getAccessSession: async () => ({ user_id: 'u1', token: 'v2-test-token', expires_at: Date.now() + 3600000 }),
  assertCurrentSession: async () => undefined,
  refreshAccessSession: async () => ({ user_id: 'u1', token: 'v2-test-token', expires_at: Date.now() + 3600000 }),
  expireAccessSession: async (_session: unknown, cb?: () => void) => { cb?.(); },
  signOut: async () => undefined,
}));

import { formatGrantBasis, useLeaveBalance, type LeaveBalanceView } from '@/hooks/hr/useLeaveBalance';
import { LeaveBalanceCards } from '../leave/LeaveBalanceCards';

const bucket = (over: Record<string, unknown> = {}) => ({ policy_id: companyId, allocated_hours: 120, adjusted_hours: 0,
  used_hours: 20, pending_hours: 8, balance_hours: 100, available_hours: 92, period_start: '2026-03-01',
  period_end: '2027-02-28', ...over });
const view = (over: Record<string, unknown> = {}) => ({ employee_id: employeeId, as_of: '2026-11-21', today: '2026-11-21',
  mode: 'HIRE_DATE', hired_on: '2025-03-01', last_day: null, last_day_source: null, contract_expired: false, mismatch: false,
  holidays_unavailable: false, annual: bucket(),
  monthly: bucket({ allocated_hours: 88, used_hours: 88, pending_hours: 0, balance_hours: 0, available_hours: 0,
    period_start: null, period_end: null }), grants: [], ...over }) as LeaveBalanceView;
const grant = (over: Record<string, unknown> = {}) => ({ bucket: 'ANNUAL', grant_date: '2026-03-01',
  expire_date: '2027-02-28', hours: 120, basis: 'ANNIVERSARY', status: 'FINAL', reason: null, mismatch: false, ...over });

function Probe(props: { employeeId?: string; asOf?: string }) {
  const result = useLeaveBalance(props);
  return <p>{result.loading ? 'loading' : result.errorCode ?? (result.data ? `mode:${result.data.mode}` : 'none')}</p>;
}
const stubFetch = (status: number, body: unknown) => {
  const fetcher = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
};
const firstUrl = (fetcher: ReturnType<typeof stubFetch>) =>
  new URL(String((fetcher.mock.calls[0] as unknown[])[0]), 'https://example.test');

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('직원 id 가 없으면 본인 잔여 경로를 기준일과 회사 헤더로 한 번 부른다', async () => {
  const fetcher = stubFetch(200, view());
  render(<Probe asOf="2026-12-01" />);
  expect(await screen.findByText('mode:HIRE_DATE')).toBeTruthy();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(firstUrl(fetcher).pathname).toBe('/api/v2/hr/me/leave-balance');
  expect(firstUrl(fetcher).searchParams.get('as_of')).toBe('2026-12-01');
  const init = (fetcher.mock.calls[0] as unknown[])[1] as RequestInit;
  expect(new Headers(init.headers).get('x-company-id')).toBe(companyId);
});

it('직원 id 가 있으면 관리자 잔여 경로에 employee_id 를 붙이고 기준일이 없으면 as_of 를 보내지 않는다', async () => {
  const fetcher = stubFetch(200, view());
  render(<Probe employeeId={employeeId} />);
  expect(await screen.findByText('mode:HIRE_DATE')).toBeTruthy();
  expect(firstUrl(fetcher).pathname).toBe('/api/v2/hr/leave-balance');
  expect(firstUrl(fetcher).searchParams.get('employee_id')).toBe(employeeId);
  expect(firstUrl(fetcher).searchParams.has('as_of')).toBe(false);
});

it('실패하면 서버 code 를 errorCode 로 돌려준다', async () => {
  stubFetch(404, { error: { code: 'EMPLOYEE_NOT_FOUND', message: '직원 없음' } });
  render(<Probe />);
  expect(await screen.findByText('EMPLOYEE_NOT_FOUND')).toBeTruthy();
});

it('연차 카드에 남은·신청 가능·발생·조정·사용·대기·사용 기간을 일·시간으로 보인다', () => {
  render(<LeaveBalanceCards view={view()} />);
  const annual = screen.getByRole('region', { name: '연차' });
  for (const text of ['12일 4시간', '11일 4시간', '15일', '0일', '2일 4시간', '1일', '2026-03-01 ~ 2027-02-28']) {
    expect(within(annual).getByText(text)).toBeTruthy();
  }
  expect(within(screen.getByRole('region', { name: '월차' })).getByText('-')).toBeTruthy();
});

it('예정 부여가 있는 버킷에만 예상 포함과 설명을 보인다', () => {
  render(<LeaveBalanceCards view={view({ grants: [grant({ grant_date: '2026-11-21', hours: 8, status: 'PROJECTED' })] })} />);
  const annual = screen.getByRole('region', { name: '연차' });
  expect(within(annual).getByText('예상 포함')).toBeTruthy();
  expect(within(annual).getByText('예정 부여가 들어 있어 확정 전 값입니다. 출근율 판정에 따라 줄 수 있습니다.')).toBeTruthy();
  expect(within(screen.getByRole('region', { name: '월차' })).queryByText('예상 포함')).toBeNull();
});

it('남은 연차가 음수면 값과 함께 부족을 글자로 보인다', () => {
  render(<LeaveBalanceCards view={view({ annual: bucket({ balance_hours: -12, available_hours: -20 }) })} />);
  const annual = screen.getByRole('region', { name: '연차' });
  expect(within(annual).getByText('-1일 4시간')).toBeTruthy();
  expect(within(annual).getByText('부족')).toBeTruthy();
  expect(within(screen.getByRole('region', { name: '월차' })).queryByText('부족')).toBeNull();
});

it('계약 종료·불일치·공휴일 띠는 값이 true 일 때만 보인다', () => {
  const texts = ['근로계약 종료일이 지났습니다. 계약 갱신이 입력되지 않으면 연차가 더 생기지 않습니다.',
    '계산과 저장된 부여가 다른 항목이 있습니다. 인사 담당에게 확인하세요.',
    '공휴일 정보를 받지 못해 일부 값이 늦게 반영될 수 있습니다.'];
  const { unmount } = render(<LeaveBalanceCards view={view()} />);
  for (const text of texts) expect(screen.queryByText(text)).toBeNull();
  unmount();
  render(<LeaveBalanceCards view={view({ contract_expired: true, mismatch: true, holidays_unavailable: true })} />);
  for (const text of texts) expect(screen.getByText(text)).toBeTruthy();
});

it('mode OFF 면 카드 대신 꺼짐 안내를 보인다', () => {
  render(<LeaveBalanceCards view={view({ mode: 'OFF', annual: null, monthly: null })} />);
  expect(screen.getByText('회사가 연차 자동 계산을 켜지 않았습니다. 인사 담당에게 문의하세요.')).toBeTruthy();
  expect(screen.queryByRole('region', { name: '연차' })).toBeNull();
});

it('admin 일 때만 입사일·마지막 재직일·출처를 보인다', () => {
  const v = view({ last_day: '2026-11-30', last_day_source: 'CONTRACT' });
  const { unmount } = render(<LeaveBalanceCards view={v} />);
  expect(screen.queryByText('2026-11-30')).toBeNull();
  unmount();
  render(<LeaveBalanceCards view={v} admin />);
  expect(screen.getByText('2025-03-01')).toBeTruthy();
  expect(screen.getByText('2026-11-30')).toBeTruthy();
  expect(screen.getByText('근로계약 종료일 기준')).toBeTruthy();
});

it('부여 내역은 날짜·종류·시간·근거·상태·사용 기간 끝을 보이고 소멸 글자는 없다', () => {
  render(<LeaveBalanceCards view={view({ grants: [grant(), grant({ bucket: 'MONTHLY', grant_date: '2026-04-01',
    hours: 8, basis: 'LOW_ATTENDANCE_MONTHLY', status: 'PROVISIONAL', mismatch: true, expire_date: '2027-03-31' })] })} />);
  const history = screen.getByRole('region', { name: '부여 내역' });
  for (const text of ['2026-03-01', '+15일', '입사 주년 (근로기준법 제60조①)', '확정', '사용 기간 끝 2027-02-28',
    '+1일', '출근율 80% 미만 월 개근분', '잠정', '계산과 다름']) {
    expect(within(history).getByText(text)).toBeTruthy();
  }
  expect(screen.queryByText(/소멸/)).toBeNull();
});

it('부여 내역이 없으면 빈 안내를 보인다', () => {
  render(<LeaveBalanceCards view={view()} />);
  expect(screen.getByText('아직 부여된 연차가 없습니다.')).toBeTruthy();
});

it('formatGrantBasis 는 LOW_ATTENDANCE_MONTHLY 라벨을 안다', () => {
  expect(formatGrantBasis('LOW_ATTENDANCE_MONTHLY')).toBe('출근율 80% 미만 월 개근분');
  expect(formatGrantBasis('ANNIVERSARY')).toBe('입사 주년 (근로기준법 제60조①)');
});
