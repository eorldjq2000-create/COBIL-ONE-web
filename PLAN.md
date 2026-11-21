---
intent: "PGR167-F: 연차 H 화면의 공통 바탕을 만든다 — PG 잔여 훅(useLeaveBalance, 지금은 '준비 중' 껍데기), 오류 code→문구(leaveErrorText), 상태 라벨·평일 시간 계산(leaveDisplay), 잔여 카드(LeaveBalanceCards, 본인·관리자 공용), PG 부여 내역 표(LeaveGrantHistory 를 PG 응답 모양으로), 화면 전체 문구를 4개 언어 파일에 넣기. 설계 docs/design/pg-leave-h/SPEC.md §2·§3 LeaveBalanceCards·§5(교차 검수 반영본). 이 레인이 병합돼야 본인 화면·신청 창·처리·조정·설정 레인이 이 위에서 돈다"
design: docs/design/pg-leave-h/SPEC.md
risk: medium
base: "d00e25d4"
owns:
  - src/hooks/hr/useLeaveBalance.ts
  - src/lib/hr/leaveErrorText.ts
  - src/lib/hr/leaveErrorText.test.ts
  - src/lib/hr/leaveDisplay.ts
  - src/lib/hr/leaveDisplay.test.ts
  - src/lib/hr/leaveHStrings.test.ts
  - src/components/hr/leave/LeaveBalanceCards.tsx
  - src/components/hr/LeaveGrantHistory.tsx
  - src/components/hr/__tests__/leaveBalanceCards.ui.test.tsx
  - src/locales/ko.json
  - src/locales/en.json
  - src/locales/ja.json
  - src/locales/zh.json
  - REPORT_PGR167-F.md
owns_source: "클로드 확인(11-21, 기준 63f7bfe3 + 설계 커밋). src/hooks/hr/useLeaveBalance.ts(59줄): :5-14 BucketBalance(옛 모양, policy_id 없음), :16-27 LeaveBalanceData(옛 Firestore 모양 uid·company_code — 쓰는 곳 없음), :29-38 formatDaysAndHours(JoinDateField.tsx:10 이 import, 바꾸지 않음), :40-53 formatGrantBasis(LeaveGrantHistory.tsx:6 이 import), :55-59 useLeaveBalance 껍데기(쓰는 곳 없음 — git grep useLeaveBalance 결과 이 파일과 LeaveGrantHistory 의 formatGrantBasis import 뿐). src/components/hr/LeaveGrantHistory.tsx(101줄): 옛 LeaveGrant(camelCase grantDate·days, src/lib/hr/leaveEntitlement.ts:4) 를 받고 :72 '소멸' 글자, 렌더하는 곳 없음(git grep LeaveGrantHistory 결과 자기 파일뿐). PG 잔여 응답 src/server/hr/leave/balance.ts:11-25(BucketBalance·GrantView·LeaveBalance), 본인 라우트 src/app/api/v2/hr/me/leave-balance/route.ts(policies 추가), 관리자 src/app/api/v2/hr/leave-balance/route.ts(employee_id 필수). 범위 src/hooks/hr/useHrScope.ts:43-46 context{companyId,branchId,enabled}. 클라이언트 src/lib/v2/client.ts:48 v2Fetch(path, {companyId, branchId, signal}), 오류 src/lib/v2/errors.ts V2Error(status, code). 쿼리 훅 src/hooks/v2/useV2Query.ts:10 useV2Query(load, enabled). 번역 src/locales/{ko,en,ja,zh}.json(CRLF, 한국어 원문이 키, 마지막 키 뒤에 새 키를 넣는다), 검사 scripts/check_i18n.js(ko.json 키만 등록 목록, t(변수) 금지). 화면 시험 설정 vitest.ui.config.mts(src/components/**/__tests__/*.ui.test.tsx), 단위 시험 vitest.config.mts(src/**/*.test.ts)."
tests_checked:
  - "src/components/staff/__tests__/JoinDateField.ui.test.tsx(166 레인) — formatDaysAndHours 결과 문자열에 기대므로 formatDaysAndHours 는 한 글자도 바꾸지 않는다"
  - "src/lib/hr/leaveEntitlement.test.ts — LeaveGrant 타입은 이 레인이 바꾸지 않는다"
verify: npx vitest run src/lib/hr/leaveErrorText.test.ts src/lib/hr/leaveDisplay.test.ts src/lib/hr/leaveHStrings.test.ts && npx vitest run -c vitest.ui.config.mts src/components/hr/__tests__/leaveBalanceCards.ui.test.tsx src/components/hr/__tests__/hrLeave.ui.test.tsx && npx tsc --noEmit -p tsconfig.json && npm run check-i18n && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR167-F — 연차 화면 공통 바탕

## 할 일

### §1 실패하는 시험 먼저 — 새 시험 파일 4개를 아래 내용 그대로 만든다
만든 뒤 §2 전에 `npx vitest run src/lib/hr/leaveErrorText.test.ts src/lib/hr/leaveDisplay.test.ts src/lib/hr/leaveHStrings.test.ts` 와 `npx vitest run -c vitest.ui.config.mts src/components/hr/__tests__/leaveBalanceCards.ui.test.tsx` 를 한 번 돌려 실패를 확인하고, REPORT 에 실패한 it 이름을 적는다.

#### §1-a src/lib/hr/leaveDisplay.test.ts
```ts
import { describe, expect, it } from 'vitest';
import { adminLeaveStatusLabel, leaveStatusLabel, suggestedHours, weekdayCount } from './leaveDisplay';

const t = (value: string) => value;

describe('leaveDisplay', () => {
  it('본인 표시 상태 라벨은 철회와 승인 취소를 나눈다', () => {
    expect(['SUBMITTED', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'CANCELLED', 'DRAFT', 'ODD'].map(s => leaveStatusLabel(t, s)))
      .toEqual(['제출', '승인', '반려', '철회', '승인 취소', '초안', 'ODD']);
  });
  it('관리자 목록 라벨은 CANCELLED 를 철회로 보인다', () => {
    expect(['SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED', 'DRAFT'].map(s => adminLeaveStatusLabel(t, s)))
      .toEqual(['제출', '승인', '반려', '철회', '초안']);
  });
  it('평일 수는 양 끝을 포함하고 토·일을 뺀다', () => {
    expect(weekdayCount('2026-11-20', '2026-11-23')).toBe(2);
    expect(weekdayCount('2026-11-21', '2026-11-22')).toBe(0);
    expect(weekdayCount('2026-11-23', '2026-11-27')).toBe(5);
    expect(weekdayCount('2026-11-23', '2026-11-23')).toBe(1);
    expect(weekdayCount('2026-11-24', '2026-11-23')).toBe(0);
  });
  it('제안 시간은 평일 수×8 — 같은 평일 8, 주말만이면 0', () => {
    expect(suggestedHours('2026-11-23', '2026-11-23')).toBe(8);
    expect(suggestedHours('2026-11-20', '2026-11-23')).toBe(16);
    expect(suggestedHours('2026-11-23', '2026-11-27')).toBe(40);
    expect(suggestedHours('2026-11-21', '2026-11-22')).toBe(0);
    expect(suggestedHours('2026-11-21', '2026-11-21')).toBe(0);
    expect(suggestedHours('2026-11-24', '2026-11-23')).toBe(0);
  });
});
```

#### §1-b src/lib/hr/leaveErrorText.test.ts
```ts
import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { leaveErrorText } from './leaveErrorText';

const t = (value: string) => `T:${value}`;
const CODES = ['EMPLOYEE_NOT_FOUND', 'LEAVE_RANGE_INVALID', 'LEAVE_UNITS_INVALID', 'LEAVE_CROSSES_GRANT_PERIOD',
  'LEAVE_BALANCE_INSUFFICIENT', 'LEAVE_PERIOD_CLOSED', 'INVALID_LEAVE_POLICY', 'LEAVE_TYPE_NOT_REQUESTABLE',
  'LEAVE_HOLIDAYS_UNAVAILABLE', 'LEAVE_SCOPE_MISMATCH', 'INVALID_STATE', 'NOT_FOUND', 'ALREADY_CANCELLED', 'CONFLICT',
  'LEAVE_ADJUST_SELF_FORBIDDEN', 'FORBIDDEN', 'LEAVE_ACCRUAL_OFF', 'LEAVE_ADJUST_OUTSIDE_PERIOD', 'LEAVE_MODE_LOCKED',
  'LEAVE_SETTINGS_INVALID', 'VALIDATION_ERROR', 'TRANSITION_NOT_ALLOWED'];
const FALLBACK = 'T:처리하지 못했습니다. 잠시 뒤 다시 시도하세요.';

it('알려진 code 는 설계 문구를 t 로 감싸 돌려준다', () => {
  expect(leaveErrorText(t, 'LEAVE_BALANCE_INSUFFICIENT')).toBe('T:남은 연차가 부족합니다.');
  expect(leaveErrorText(t, 'LEAVE_SCOPE_MISMATCH')).toBe('T:신청의 지점이 직원 소속 지점과 다릅니다. 반려하고 직원이 다시 신청하게 하세요.');
  expect(leaveErrorText(t, 'LEAVE_HOLIDAYS_UNAVAILABLE')).toBe('T:공휴일 정보를 받지 못해 지금은 처리할 수 없습니다. 잠시 뒤 다시 시도하세요.');
  expect(leaveErrorText(t, 'LEAVE_MODE_LOCKED')).toBe('T:연차 원장 기록이 있어 방식을 바꿀 수 없습니다. 출근 기준은 바꿀 수 있습니다.');
});

it('모르는 code·없는 code 는 기본 문구', () => {
  for (const code of ['WHATEVER', 'NETWORK', null, undefined, '']) expect(leaveErrorText(t, code)).toBe(FALLBACK);
});

it('표의 22개 code 는 모두 서로 다른 문구이고 기본 문구가 아니다', () => {
  const texts = CODES.map(code => leaveErrorText(t, code));
  expect(new Set(texts).size).toBe(CODES.length);
  expect(texts).not.toContain(FALLBACK);
});

it('모든 문구는 4개 언어 파일에 키로 있다', () => {
  const plain = (value: string) => value;
  const keys = [...CODES.map(code => leaveErrorText(plain, code)), leaveErrorText(plain, null)];
  for (const lang of ['ko', 'en', 'ja', 'zh']) {
    const dict = JSON.parse(readFileSync(`src/locales/${lang}.json`, 'utf8')) as Record<string, string>;
    expect(keys.filter(key => !(key in dict)), lang).toEqual([]);
  }
});
```

#### §1-c src/lib/hr/leaveHStrings.test.ts
```ts
import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// docs/design/pg-leave-h/SPEC.md §5-2·§5-3 의 화면 문구. 다른 레인은 이 글자 그대로 t('…') 로 쓴다.
const STRINGS = [
  '제출', '승인', '반려', '철회', '승인 취소', '초안',
  '내 연차', '내 신청', '신청 처리', '직원별 연차', '연차 설정', '기준일', '연차', '월차', '남은 연차', '신청 가능',
  '발생', '조정', '사용', '신청 대기', '사용 기간', '부족', '예상 포함', '남은',
  '예정 부여가 들어 있어 확정 전 값입니다. 출근율 판정에 따라 줄 수 있습니다.',
  '근로계약 종료일이 지났습니다. 계약 갱신이 입력되지 않으면 연차가 더 생기지 않습니다.',
  '계산과 저장된 부여가 다른 항목이 있습니다. 인사 담당에게 확인하세요.',
  '공휴일 정보를 받지 못해 일부 값이 늦게 반영될 수 있습니다.',
  '회사가 연차 자동 계산을 켜지 않았습니다. 인사 담당에게 문의하세요.',
  '입사일', '마지막 재직일', '근로계약 종료일 기준', '퇴사일 기준', '다시 시도', '불러오는 중',
  '부여 내역', '확정', '잠정', '예정', '계산과 다름', '사용 기간 끝', '아직 부여된 연차가 없습니다.',
  '휴가 종류', '시작일', '종료일', '사용 시간', '반차 4시간', '하루 8시간', '신청', '닫기', '선택하세요',
  '하루는 1~8시간, 여러 날은 8시간 단위입니다. 주말·공휴일은 빼고 입력하세요.',
  '신청 후 남는 시간(예상)', '남은 연차보다 많습니다', '신청했습니다. 승인 전까지 제출 상태입니다.',
  '신청할 수 있는 휴가 종류가 없습니다. 인사 담당에게 문의하세요.', '휴가 신청',
  '문서번호', '기간', '상태', '지난 휴가 종류', '신청 내역이 없습니다.',
  '이 신청을 철회할까요? 철회하면 다시 신청해야 합니다.', '철회했습니다.', '승인된 휴가 취소는 인사 담당에게 요청하세요.',
  '직원', '직원을 선택하세요', '연차 조정', '사용 되돌림', '사유', '원장 기록이 없습니다.', '휴가 원장',
  '조정 후 남는 연차(예상)', '조정 후 연차가 음수가 됩니다.', '음수가 되는 것을 확인했습니다',
  '연차는 법정 기준만큼 자동으로 생깁니다. 더 주는 것은 조정으로 합니다.',
  '저장한 조정은 지울 수 없습니다. 되돌리려면 반대 부호로 다시 조정하세요.',
  '빼려면 음수, 더하려면 양수로 입력하세요.', '조정 저장', '조정했습니다.', '현재',
  '연차 계산 방식', '끔', '입사일 기준', '1월 1일 기준', '출근 기준', '예외 기록 기준', '출퇴근 기록 기준',
  '연차 계산 시작일', '아직 켜지 않음', '저장', '저장했습니다.', '권한이 없습니다.', '휴가 정책',
  '켜면 오늘부터 연차가 법정 기준대로 생깁니다. 첫 연차가 기록되면 방식을 바꿀 수 없습니다. 진행할까요?',
  '저장하면 연차 자동 계산 실행 계정이 지금 로그인한 계정으로 바뀝니다.',
  '승인 취소 사유', '승인했습니다.', '반려했습니다.', '승인을 취소했습니다.',
  '취소하면 이 신청은 목록에서 빠집니다. 법정 연차는 사용분이 되돌아갑니다.', '고른 기간에 평일이 없습니다.',
  '이 달의 휴가 신청이 없습니다.', '휴가 신청 내역', '조회 연월', '처리', '직원 정보 없음',
  '연차 원장 기록이 있어 방식을 바꿀 수 없습니다. 출근 기준은 바꿀 수 있습니다.',
];

it('H 화면 문구는 중복 없이 4개 언어 파일 모두에 키로 있다', () => {
  expect(new Set(STRINGS).size).toBe(STRINGS.length);
  for (const lang of ['ko', 'en', 'ja', 'zh']) {
    const dict = JSON.parse(readFileSync(`src/locales/${lang}.json`, 'utf8')) as Record<string, string>;
    expect(STRINGS.filter(key => !(key in dict)), lang).toEqual([]);
    expect(STRINGS.filter(key => typeof dict[key] !== 'string' || dict[key].trim() === ''), lang).toEqual([]);
  }
});
```

#### §1-d src/components/hr/__tests__/leaveBalanceCards.ui.test.tsx
```tsx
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
```

### §2 src/lib/hr/leaveDisplay.ts 새로 만들기 (순수 함수, 'use client' 없음)
- `export function leaveStatusLabel(t: (k: string) => string, status: string): string` — switch: SUBMITTED→t('제출'), APPROVED→t('승인'), REJECTED→t('반려'), WITHDRAWN→t('철회'), CANCELLED→t('승인 취소'), DRAFT→t('초안'), 그 밖→status 그대로(t 를 부르지 않는다).
- `export function adminLeaveStatusLabel(t, status)` — CANCELLED 면 t('철회'), 그 밖은 leaveStatusLabel(t, status).
- `export function weekdayCount(start: string, end: string): number` — 'YYYY-MM-DD' 를 `Date.UTC(y, m-1, d)` 로 바꿔 하루씩(86400000ms) 더하며 `getUTCDay()` 가 1~5 인 날을 센다. end < start 면 0. `new Date('YYYY-MM-DD')`·`toISOString` 은 쓰지 않는다.
- `export function suggestedHours(start: string, end: string): number` — `weekdayCount(start, end) * 8` 한 줄(같은 평일 8, 주말만 0 — 0 이면 화면이 칸을 비운다, 설계 SPEC §2-3·M11).

### §3 src/lib/hr/leaveErrorText.ts 새로 만들기
- `export function leaveErrorText(t: (k: string) => string, code: string | null | undefined): string` — switch(code) 로 아래 22 갈래, default 는 t('처리하지 못했습니다. 잠시 뒤 다시 시도하세요.'). 각 갈래는 `return t('…');` 로 문구를 글자 그대로 쓴다(변수에 담아 t(변수) 로 부르지 않는다 — scripts/check_i18n.js 가 동적 호출로 센다).

| code | 문구 |
|---|---|
| EMPLOYEE_NOT_FOUND | 직원 정보가 연결되지 않았습니다. 인사 담당에게 문의하세요. |
| LEAVE_RANGE_INVALID | 종료일이 시작일보다 앞설 수 없습니다. |
| LEAVE_UNITS_INVALID | 하루는 1~8시간, 여러 날은 8시간 단위로 입력하세요. |
| LEAVE_CROSSES_GRANT_PERIOD | 연차 사용 기간을 넘는 날짜입니다. 기간 안에서 나눠 신청하세요. |
| LEAVE_BALANCE_INSUFFICIENT | 남은 연차가 부족합니다. |
| LEAVE_PERIOD_CLOSED | 마감한 달이라 처리할 수 없습니다. |
| INVALID_LEAVE_POLICY | 이 날짜에는 쓸 수 없는 휴가 종류입니다. |
| LEAVE_TYPE_NOT_REQUESTABLE | 관리자가 등록하는 휴가 종류입니다. 인사 담당에게 문의하세요. |
| LEAVE_HOLIDAYS_UNAVAILABLE | 공휴일 정보를 받지 못해 지금은 처리할 수 없습니다. 잠시 뒤 다시 시도하세요. |
| LEAVE_SCOPE_MISMATCH | 신청의 지점이 직원 소속 지점과 다릅니다. 반려하고 직원이 다시 신청하게 하세요. |
| INVALID_STATE | 이미 처리된 신청입니다. 목록을 새로 불러왔습니다. |
| NOT_FOUND | 신청을 찾을 수 없습니다. 목록을 새로 불러왔습니다. |
| ALREADY_CANCELLED | 이미 취소된 휴가입니다. |
| CONFLICT | 처리할 수 없는 상태입니다. 이미 근태에 반영된 휴가일 수 있습니다. |
| LEAVE_ADJUST_SELF_FORBIDDEN | 본인 연차는 직접 조정할 수 없습니다. 다른 인사 담당에게 요청하세요. |
| FORBIDDEN | 권한이 없습니다. |
| LEAVE_ACCRUAL_OFF | 연차 자동 계산이 꺼져 있어 조정할 수 없습니다. |
| LEAVE_ADJUST_OUTSIDE_PERIOD | 이 날짜는 사용 기간 밖입니다. 기간 안의 날짜를 고르세요. |
| LEAVE_MODE_LOCKED | 연차 원장 기록이 있어 방식을 바꿀 수 없습니다. 출근 기준은 바꿀 수 있습니다. |
| LEAVE_SETTINGS_INVALID | 저장된 연차 설정을 읽을 수 없습니다. 관리자에게 문의하세요. |
| VALIDATION_ERROR | 입력을 확인하세요. |
| TRANSITION_NOT_ALLOWED | 이 상태에서는 할 수 없는 처리입니다. 목록을 새로 불러왔습니다. |

### §4 src/hooks/hr/useLeaveBalance.ts 다시 쓰기
- :1 "use client" 유지. :29-38 `formatDaysAndHours` 는 한 글자도 바꾸지 않는다.
- :40-53 `formatGrantBasis` 의 switch 에 `case "LOW_ATTENDANCE_MONTHLY": return "출근율 80% 미만 월 개근분";` 를 FISCAL_ANNUAL 갈래 뒤에 더한다. 다른 갈래는 그대로.
- :3 의 leaveEntitlement import 와 :5-27 의 옛 `BucketBalance`·`LeaveBalanceData` 를 지우고 아래 타입으로 바꾼다(옛 타입을 쓰는 곳 없음 — owns_source).
```ts
export interface BucketBalance { policy_id: string; allocated_hours: number; adjusted_hours: number; used_hours: number;
  pending_hours: number; balance_hours: number; available_hours: number; period_start: string | null; period_end: string | null }
export interface GrantView { bucket: 'MONTHLY' | 'ANNUAL'; grant_date: string; expire_date: string; hours: number; basis: string;
  status: 'FINAL' | 'PROVISIONAL' | 'PROJECTED'; reason: string | null; mismatch: boolean }
export interface LeavePolicyOption { id: string; code: string; name: string; accrual: string | null }
export interface LeaveBalanceView { employee_id: string; as_of: string; today: string; mode: 'OFF' | 'HIRE_DATE' | 'FISCAL_JAN1';
  hired_on: string; last_day: string | null; last_day_source: 'CONTRACT' | 'TERMINATED_ON' | null; contract_expired: boolean;
  mismatch: boolean; holidays_unavailable: boolean; monthly: BucketBalance | null; annual: BucketBalance | null;
  grants: GrantView[]; policies?: LeavePolicyOption[] }
```
- `export function hasProjected(view: LeaveBalanceView, bucket: 'MONTHLY' | 'ANNUAL'): boolean` — `view.grants.some(g => g.bucket === bucket && g.status === 'PROJECTED')`.
- :55-59 껍데기를 지우고 `export function useLeaveBalance(opts: { employeeId?: string; asOf?: string; enabled?: boolean } = {})` 로:
  - `const scope = useHrScope();` 의 `context.companyId`·`branchId`·`enabled`.
  - `useCallback` 로 load 를 만든다: 경로 = employeeId 가 있으면 `/api/v2/hr/leave-balance`, 없으면 `/api/v2/hr/me/leave-balance`. `URLSearchParams` 에 employeeId 가 있으면 `employee_id`, asOf 가 있으면 `as_of` 를 넣고, 하나라도 있으면 `?` 로 붙인다. `v2Fetch<LeaveBalanceView>(path, { companyId, branchId, signal })`.
  - `const query = useV2Query(load, scope.context.enabled && (opts.enabled ?? true));`
  - 돌려주는 값: `{ data: query.data, loading: scope.loading || query.loading, errorCode, refetch: query.refetch }`. `errorCode` = query.error 가 V2Error 면 그 `.code`, 다른 Error 면 'NETWORK', 없으면 null. scope.error 가 있고 query.error 가 없으면 'NETWORK'.

### §5 src/components/hr/LeaveGrantHistory.tsx 다시 쓰기 (PG 부여 모양)
- props 를 `{ grants: GrantView[] }` 하나로 바꾼다(옛 mode·joinDate·hireDateBasisTotal 은 렌더하는 곳이 없다 — owns_source). named export `LeaveGrantHistory` 유지.
- `<section aria-labelledby="leave-grant-history-title">` 안 `<h3 id="leave-grant-history-title">{t('부여 내역')}</h3>`. id 는 `useId()` 로 만든다.
- grants 0개 → `<p>{t('아직 부여된 연차가 없습니다.')}</p>`.
- 각 줄(`<li>`): `<span>{grant.grant_date}</span>` · 종류 `{grant.bucket === 'ANNUAL' ? t('연차') : t('월차')}` · `<span>+{formatDaysAndHours(grant.hours)}</span>` · `<span>{formatGrantBasis(grant.basis)}</span>` · 상태 FINAL→t('확정') PROVISIONAL→t('잠정') PROJECTED→t('예정') · `grant.mismatch` 면 `<span>{t('계산과 다름')}</span>` · `<span>{t('사용 기간 끝')} {grant.expire_date}</span>`.
- 375 에서는 줄바꿈(flex-wrap), 숫자에 `tabular-nums`. 기존 lucide 아이콘·색 클래스는 써도 된다. "소멸" 글자는 쓰지 않는다.

### §6 src/components/hr/leave/LeaveBalanceCards.tsx 새로 만들기
- 'use client'. `export function LeaveBalanceCards({ view, admin = false }: { view: LeaveBalanceView; admin?: boolean })`.
- view.mode === 'OFF' 또는 annual·monthly 둘 다 null → `<p>{t('회사가 연차 자동 계산을 켜지 않았습니다. 인사 담당에게 문의하세요.')}</p>` 만(카드·부여 내역 없음). 띠·admin 줄은 그 아래 그대로 보여도 된다.
- 카드 두 개를 `grid gap-3 sm:grid-cols-2` 안에 연차(annual) 먼저, 월차(monthly) 다음. 각 카드 = `<section aria-labelledby={id}>` + `<h3 id={id}>{t('연차')}</h3>`(또는 t('월차')). bucket 이 null 이면 그 카드는 값 0, 기간 '-'.
  - 줄: `{t('남은 연차')}` 값 formatDaysAndHours(balance_hours) — balance_hours < 0 이면 값 뒤 `<span>{t('부족')}</span>`.
  - `{t('신청 가능')}` 값 formatDaysAndHours(available_hours).
  - hasProjected(view, 'ANNUAL'|'MONTHLY') 면 `<span>{t('예상 포함')}</span>` 과 `<p>{t('예정 부여가 들어 있어 확정 전 값입니다. 출근율 판정에 따라 줄 수 있습니다.')}</p>`.
  - `{t('발생')}`·`{t('조정')}`·`{t('사용')}`·`{t('신청 대기')}` 값은 각각 allocated·adjusted·used·pending 을 formatDaysAndHours 로, 값만 한 요소에(`<dd>`).
  - `{t('사용 기간')}` 값 = period_start && period_end 면 `${period_start} ~ ${period_end}`, 아니면 '-'. 한 요소에.
  - 값은 `<dl>`/`<dt>`/`<dd>` 로, `tabular-nums`.
- 띠(`role="status"` 없는 `<p>`, 글자로): contract_expired → '근로계약 종료일이 지났습니다. 계약 갱신이 입력되지 않으면 연차가 더 생기지 않습니다.', mismatch → '계산과 저장된 부여가 다른 항목이 있습니다. 인사 담당에게 확인하세요.', holidays_unavailable → '공휴일 정보를 받지 못해 일부 값이 늦게 반영될 수 있습니다.' (모두 t()).
- admin 이면: `{t('입사일')} <span>{view.hired_on}</span>` · `{t('마지막 재직일')} <span>{view.last_day ?? '-'}</span>` · last_day_source CONTRACT→`<span>{t('근로계약 종료일 기준')}</span>`, TERMINATED_ON→`<span>{t('퇴사일 기준')}</span>`. admin 이 아니면 이 줄 전체를 그리지 않는다.
- 부여 내역: OFF 가 아니면 카드 아래 `<LeaveGrantHistory grants={view.grants} />`.
- 파일 199줄 이하.

### §7 번역 4개 파일
- `src/locales/ko.json` 에 §1-b 의 문구 23개(22 code + 기본 문구)와 §1-c 의 STRINGS 중 **없는 키만** 더한다. 값은 키와 같은 한국어.
- `src/locales/en.json`·`ja.json`·`zh.json` 에도 같은 키 중 없는 것만 더하고 값은 그 언어 번역(빈 문자열 금지).
- 넣는 자리: 각 파일 마지막 키 줄(`}` 바로 앞 줄) 뒤. 앞 줄 끝에 쉼표를 붙인다. 줄바꿈은 파일의 CRLF 그대로, 들여쓰기 2칸, BOM 없이.
- 이미 있는 키의 값은 바꾸지 않는다. 다른 키를 지우거나 순서를 바꾸지 않는다.
- 끝나면 `node -e "for (const l of ['ko','en','ja','zh']) JSON.parse(require('fs').readFileSync('src/locales/'+l+'.json','utf8'))"` 로 네 파일이 JSON 으로 읽히는지 확인한다.

### §8 확인·보고·커밋
- verify 명령을 포그라운드로 끝까지 돌려 exit 0 을 확인한다. 실패하면 고치고 다시 돈다. 시험 파일(§1)의 단언은 바꾸지 않는다.
- `REPORT_PGR167-F.md`: §1 실패 확인 it 이름, 각 § 결과, verify 마지막 20줄, 번역 파일별 더한 키 수.
- 커밋:
git commit -m "feat(hr): PGR167-F 연차 화면 공통 바탕 — PG 잔여 훅·오류 문구·상태 라벨·잔여 카드·부여 내역·H 문구 4개 언어"

## 허용
- 새 파일 src/lib/hr/leaveDisplay.ts·leaveErrorText.ts·src/components/hr/leave/LeaveBalanceCards.tsx 만들기.
- LeaveGrantHistory 의 props 를 GrantView[] 로 바꾸기(렌더하는 곳 없음).
- useLeaveBalance.ts 의 옛 타입 LeaveBalanceData 지우기(쓰는 곳 없음).

## 금지
- owns 밖 파일 수정 금지. 특히 src/server/**·src/app/api/**·src/components/staff/JoinDateField.tsx:10(formatDaysAndHours import)·src/lib/hr/leaveEntitlement.ts:4.
- src/hooks/hr/useLeaveBalance.ts:29-38 formatDaysAndHours 변경 금지. §1 시험의 단언·기대값 변경·삭제·skip 금지, 시험 timeout 변경 금지.
- leaveErrorText·카드에서 `t(변수)` 금지(문구는 글자 그대로, scripts/check_i18n.js:71 이 동적 호출을 센다). 서버 message 를 화면에 보이는 코드 금지.
- `new Date().toISOString()`·`new Date('YYYY-MM-DD')` 로 날짜 계산 금지(kst-guard). 화면에서 fetch 직접 호출 금지(src/lib/v2/client.ts:48 v2Fetch 사용, direct-fetch-ratchet).
- 번역 파일의 기존 키 값 변경·삭제·재정렬 금지. scripts/check_i18n.js·scripts/harness/*baseline.json 수정 금지.
