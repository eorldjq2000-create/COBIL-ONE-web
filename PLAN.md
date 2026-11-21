---
intent: "PGR167-R: 휴가 신청 창(HrLeaveFormModal)을 본인 신청 하나로 다시 쓴다 — mode 제거, 종류는 PG 잔여 응답의 policies, 남은 시간 표시, 날짜 바뀌면 사용 시간 다시 제안(평일 0 이면 비움), 반차·하루 버튼, 창마다 멱등 키 하나, code 별 오류 문구. 설계 docs/design/pg-leave-h/SPEC.md §3 E2·§6, FLOW §2, WIREFRAME E2"
design: docs/design/pg-leave-h/SPEC.md
risk: medium
base: "afd6d7d7"
owns:
  - src/components/hr/HrLeaveFormModal.tsx
  - src/components/approval/ApprovalFormModal.tsx
  - src/components/hr/__tests__/hrLeaveSubmit.ui.test.tsx
  - src/components/hr/__tests__/hrLeave.ui.test.tsx
  - src/components/approval/__tests__/approvalLeavePg.ui.test.tsx
  - REPORT_PGR167-R.md
owns_source: "클로드 확인(11-21, 기준 PGR167-F 병합 위). src/components/hr/HrLeaveFormModal.tsx(76줄): :13-18 props(mode 'draft'/'submit'), :19-23 zod 입력 스키마, :25 requestable(code), :27 named export, :29-31 useHrRows employees·leave-policies + useV2Mutation, :38 isOpen false 면 null, :48-54 submit 은 v2Mutate('/api/v2/hr/me/leave-requests'), draft 는 r/leave-requests, :59-75 ModalPortal dialog. 호출부 3곳: src/components/approval/ApprovalFormModal.tsx:96-101(mode=\"submit\" — :98 줄을 지운다), src/app/[lang]/hr/components/HrModals.tsx:7-8(mode 없음, 안 고침), src/components/hr/HrLeaveTab.tsx:48(레인 A, 안 고침). 이 파일을 렌더·목으로 쓰는 시험: src/components/hr/__tests__/hrLeaveSubmit.ui.test.tsx(71줄, 통째로 다시 씀), src/components/hr/__tests__/hrLeave.ui.test.tsx:16-31(초안 시험 — 바꿈, :33-43 전이 시험은 그대로), src/components/approval/__tests__/approvalLeavePg.ui.test.tsx:22-30 목·:44-51 'mode:submit' 단언(mode 가 없어졌음을 단언하도록 바꿈). 잔여 훅 src/hooks/hr/useLeaveBalance.ts useLeaveBalance({asOf,enabled}) → {data:LeaveBalanceView(policies?: {id,code,name,accrual}[], annual/monthly BucketBalance{policy_id,available_hours}), loading, errorCode, refetch}, 경로 /api/v2/hr/me/leave-balance(?as_of=). 표시 src/lib/hr/leaveDisplay.ts suggestedHours·weekdayCount, src/lib/hr/leaveErrorText.ts leaveErrorText(t, code). 쓰기 src/lib/v2/client.ts:134 v2Mutate(path, init{method,body,headers,companyId,branchId}, {retries}) — init.headers 의 Idempotency-Key 를 그대로 쓴다(:27-34). 오류 code src/lib/v2/errors.ts V2Error.code. 범위 src/hooks/hr/useHrScope.ts useHrScope().context{companyId,branchId,enabled}. 종류 거름 src/lib/hr/leaveTypes.ts isRequestableLeaveType·normalizeLeaveType. 시험 목 src/components/hr/__tests__/hrTestSupport.ts:19-59 network()(/api/v2/me·/api/v2/r/* 만, 공용 — 안 고침)."
tests_checked:
  - "src/components/hr/__tests__/hrLeave.ui.test.tsx:33-43 — 전이 시험, 바꾸지 않고 통과"
  - "src/components/approval/__tests__/approvalLeavePg.ui.test.tsx:53-78 — 바꾸지 않고 통과"
verify: npx vitest run -c vitest.ui.config.mts src/components/hr/__tests__/hrLeaveSubmit.ui.test.tsx src/components/hr/__tests__/hrLeave.ui.test.tsx src/components/approval/__tests__/approvalLeavePg.ui.test.tsx && npx tsc --noEmit -p tsconfig.json && npm run check-i18n && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 2
prior_failure:
  - 시험 '거부되면 code 문구를 창 위에 보이고…' 의 알림 단언을 계약 §1(PLAN 의 그 it) 원문 '하루는 1~8시간, 여러 날은 8시간 단위로 입력하세요.' 대신 안내 문단 문구로 잘못 옮겨 적어 verify 가 1건 실패했다 — 계약 기대값이 틀린 것이 아니다
open:
  - none
---

# PGR167-R — 휴가 신청 창

## 할 일

### §0 재시도(attempt 2) — 작업 트리에 지난 시도의 구현(HrLeaveFormModal.tsx·ApprovalFormModal.tsx·시험 3개·REPORT)이 커밋되지 않은 채 있다. 지우지 말고 이어서 한다: `src/components/hr/__tests__/hrLeaveSubmit.ui.test.tsx` 의 it '거부되면 code 문구를 창 위에 보이고 입력을 유지, 다시 누르면 같은 멱등 키' 안의 `findByRole('alert')` 단언 한 줄(지금 :141)의 기대 문자열을 아래 §1 원문대로 `'하루는 1~8시간, 여러 날은 8시간 단위로 입력하세요.'` 로 바꾼다. 같은 파일 :105 의 안내 문단 단언(`getByText('하루는 1~8시간, 여러 날은 8시간 단위입니다. 주말·공휴일은 빼고 입력하세요.')`)과 HrLeaveFormModal.tsx 의 안내 `<p>` 는 그대로 둔다. src/lib/hr/leaveErrorText.ts 는 고치지 않는다. 그 뒤 verify 를 처음부터 끝까지 돌리고 exit 0 이면 REPORT 를 갱신하고 허용 절의 커밋을 한다.

### §1 실패하는 시험 먼저
#### §1-a src/components/hr/__tests__/hrLeaveSubmit.ui.test.tsx 를 통째로 이 내용으로 바꾼다
```tsx
import './hrTestSupport';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';
import { branchId, companyId, employeeId, otherId, projectId, taskId } from './hrFixtures';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

import { HrLeaveFormModal } from '../HrLeaveFormModal';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const annual = { policy_id: projectId, allocated_hours: 120, adjusted_hours: 0, used_hours: 8, pending_hours: 0,
  balance_hours: 112, available_hours: 10, period_start: '2026-01-01', period_end: '2026-12-31' };
const view = (policies: unknown[]) => ({ employee_id: employeeId, as_of: '2026-11-21', today: '2026-11-21', mode: 'HIRE_DATE',
  hired_on: '2025-01-01', last_day: null, last_day_source: null, contract_expired: false, mismatch: false,
  holidays_unavailable: false, monthly: null, annual, grants: [], policies });
const POLICIES = [
  { id: projectId, code: 'ANNUAL', name: '기본 연차', accrual: 'STATUTORY_ANNUAL' },
  { id: otherId, code: 'FAMILY_EVENT', name: '경조 휴가', accrual: null },
  { id: taskId, code: 'UNEXCUSED_ABSENCE', name: '무단결근', accrual: null },
];

function api(opts: { policies?: unknown[]; submit?: number; code?: string } = {}) {
  const base = network().fetcher;
  const balance = vi.fn(async (_url: string) => Response.json(view(opts.policies ?? POLICIES)));
  const submit = vi.fn(async (_url: string, _init?: RequestInit) => (opts.submit ?? 201) < 400
    ? Response.json({ id: 'lr-1', status: 'SUBMITTED' }, { status: 201 })
    : Response.json({ error: { code: opts.code ?? 'LEAVE_UNITS_INVALID' } }, { status: opts.submit }));
  vi.stubGlobal('fetch', vi.fn(async (path: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(path), 'https://example.test');
    if (url.pathname === '/api/v2/hr/me/leave-balance') return balance(url.pathname + url.search);
    if (url.pathname === '/api/v2/hr/me/leave-requests') return submit(String(path), init);
    return base(path, init);
  }));
  return { balance, submit };
}
const open = (onSubmit = vi.fn(), onClose = vi.fn()) =>
  render(<HrLeaveFormModal isOpen onClose={onClose} onSubmit={onSubmit} />);
const pick = (start: string, end: string) => {
  fireEvent.change(screen.getByLabelText('휴가 종류'), { target: { value: projectId } });
  fireEvent.change(screen.getByLabelText('시작일'), { target: { value: start } });
  fireEvent.change(screen.getByLabelText('종료일'), { target: { value: end } });
};
const hours = () => (screen.getByLabelText('사용 시간') as HTMLInputElement);

it('닫힌 창은 잔여·신청 경로를 부르지 않는다', async () => {
  const { balance, submit } = api();
  render(<HrLeaveFormModal isOpen={false} onClose={() => undefined} onSubmit={() => undefined} />);
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(balance).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('종류는 잔여 응답의 policies, 법정은 남은 시간, 신청할 수 없는 종류(무단결근)는 뺀다, 첫 조회는 as_of 없음', async () => {
  const { balance } = api();
  open();
  expect(await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' })).toBeTruthy();
  expect(screen.getByRole('option', { name: '경조 휴가' })).toBeTruthy();
  expect(screen.queryByRole('option', { name: /무단결근/ })).toBeNull();
  expect(balance.mock.calls[0][0]).toBe('/api/v2/hr/me/leave-balance');
});

it('날짜를 바꾸면 사용 시간을 다시 제안하고 시작일이 정해지면 그 날로 다시 조회한다', async () => {
  const { balance } = api();
  open();
  await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' });
  pick('2026-11-23', '2026-11-27');
  expect(hours().value).toBe('40');
  fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '2026-11-24' } });
  expect(hours().value).toBe('16');
  await waitFor(() => expect(balance.mock.calls.map(call => call[0])).toContain('/api/v2/hr/me/leave-balance?as_of=2026-11-23'));
  expect(hours().min).toBe('1');
  expect(hours().step).toBe('1');
});

it('주말만 고르면 사용 시간을 비우고 평일 없음 안내', async () => {
  api();
  open();
  await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' });
  pick('2026-11-21', '2026-11-22');
  expect(hours().value).toBe('');
  expect(screen.getByText('고른 기간에 평일이 없습니다.')).toBeTruthy();
});

it('시작일을 종료일 뒤로 바꾸면 종료일을 시작일과 같게 맞춘다', async () => {
  api();
  open();
  await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' });
  pick('2026-11-23', '2026-11-24');
  fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2026-11-26' } });
  expect((screen.getByLabelText('종료일') as HTMLInputElement).value).toBe('2026-11-26');
});

it('같은 날이면 반차·하루 버튼, 법정이면 안내·남는 시간(예상)·부족 경고', async () => {
  api();
  open();
  await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' });
  pick('2026-11-23', '2026-11-23');
  expect(hours().value).toBe('8');
  fireEvent.click(screen.getByRole('button', { name: '반차 4시간' }));
  expect(hours().value).toBe('4');
  expect(screen.getByText('하루는 1~8시간, 여러 날은 8시간 단위입니다. 주말·공휴일은 빼고 입력하세요.')).toBeTruthy();
  expect(screen.getByText('신청 후 남는 시간(예상) 6시간')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '2026-11-24' } });
  expect(screen.getByText('남은 연차보다 많습니다')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '반차 4시간' })).toBeNull();
});

it('신청은 본인 경로로 키 4개를 한 번 보내고 토스트·onSubmit·닫기, 일반 행 쓰기는 0회', async () => {
  const { submit } = api();
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  open(onSubmit, onClose);
  await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' });
  pick('2026-11-23', '2026-11-23');
  fireEvent.click(screen.getByRole('button', { name: '신청' }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  const [url, init] = submit.mock.calls[0];
  expect(url).toBe('/api/v2/hr/me/leave-requests');
  expect(init?.method).toBe('POST');
  expect(JSON.parse(String(init?.body))).toEqual({ leave_policy_id: projectId, starts_on: '2026-11-23', ends_on: '2026-11-23', units: '8' });
  const headers = new Headers(init?.headers);
  expect(headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
  expect(headers.get('x-company-id')).toBe(companyId);
  expect(headers.get('x-branch-id')).toBe(branchId);
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(toast.success).toHaveBeenCalledWith('신청했습니다. 승인 전까지 제출 상태입니다.');
});

it('거부되면 code 문구를 창 위에 보이고 입력을 유지, 다시 누르면 같은 멱등 키', async () => {
  const { submit } = api({ submit: 400, code: 'LEAVE_UNITS_INVALID' });
  const onClose = vi.fn();
  open(vi.fn(), onClose);
  await screen.findByRole('option', { name: '기본 연차 · 남은 1일 2시간' });
  pick('2026-11-23', '2026-11-23');
  fireEvent.click(screen.getByRole('button', { name: '신청' }));
  expect((await screen.findByRole('alert')).textContent).toBe('하루는 1~8시간, 여러 날은 8시간 단위로 입력하세요.');
  expect(hours().value).toBe('8');
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '신청' }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
  const key = (n: number) => new Headers(submit.mock.calls[n][1]?.headers).get('Idempotency-Key');
  expect(key(1)).toBe(key(0));
});

it('신청할 수 있는 종류가 없으면 안내하고 신청 버튼은 비활성', async () => {
  api({ policies: [POLICIES[2]] });
  open();
  expect(await screen.findByText('신청할 수 있는 휴가 종류가 없습니다. 인사 담당에게 문의하세요.')).toBeTruthy();
  expect((screen.getByRole('button', { name: '신청' }) as HTMLButtonElement).disabled).toBe(true);
});
```
#### §1-b src/components/hr/__tests__/hrLeave.ui.test.tsx:16-31 (초안 시험 한 개)만 이 it 하나로 바꾼다 (:1-15 import·props 와 :33-43 전이 시험은 그대로. 바꾼 뒤 안 쓰는 import `employeeId`·`projectId`·`fireEvent`·`waitFor` 는 :33-43 이 쓰는지 보고 안 쓰는 것만 지운다)
```tsx
it('닫힌 신청 창은 아무 요청도 하지 않고 그리지 않는다', async () => {
  const api = network();
  render(<HrLeaveFormModal isOpen={false} onClose={() => undefined} onSubmit={() => undefined} />);
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(api.fetcher).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});
```
#### §1-c src/components/approval/__tests__/approvalLeavePg.ui.test.tsx
- :23 목 props 타입은 그대로, :25 `<span>{'mode:' + props.mode}</span>` → `<span>{'mode:' + String(props.mode ?? 'none')}</span>`.
- :44 it 이름 → `'휴가신청서를 고르면 결재 엔진 대신 PG 본인 신청 모달(mode 속성 없음)을 연다'`, :48 `'mode:submit'` → `'mode:none'`. 나머지 줄 불변.

세 시험을 만든 뒤 §2 전에 `npx vitest run -c vitest.ui.config.mts src/components/hr/__tests__/hrLeaveSubmit.ui.test.tsx src/components/approval/__tests__/approvalLeavePg.ui.test.tsx` 로 실패를 확인하고 REPORT 에 실패한 it 이름을 적는다.

### §2 src/components/hr/HrLeaveFormModal.tsx 다시 쓰기
- props `{ isOpen: boolean; onClose: () => void; onSubmit: (data: { leave_policy_id: string; starts_on: string; ends_on: string; units: string }) => void }` — :15 leaveForm·setLeaveForm·:17 mode 를 지운다. named export `HrLeaveFormModal` 유지.
- `isOpen` 이 false 면 훅만 부르고(아래 enabled:false) `null` 을 돌린다. 닫힌 창은 어떤 fetch 도 하지 않는다 — :29-31 의 useHrRows employees·leave-policies·useV2Mutation 은 지운다.
- 상태: policyId, start, end, hours(문자열), error(string|null), sending, key(문자열). `useEffect(() => { if (isOpen) { key = crypto.randomUUID(); error = null } }, [isOpen])` 로 창을 열 때마다 키 하나.
- 잔여: `const asOf = /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : undefined; const balance = useLeaveBalance({ asOf, enabled: isOpen });` `const scope = useHrScope();`
- 마지막 응답 유지: `useV2Query` 는 as_of 가 바뀌면 다시 읽는 동안 data 를 null 로 돌린다(src/hooks/v2/useV2Query.ts:36). 그래서 `const [view, setView] = useState<LeaveBalanceView | null>(null); useEffect(() => { if (balance.data) setView(balance.data); }, [balance.data]);` 로 마지막 응답을 들고, 아래는 모두 `view` 를 쓴다(창을 닫으면 setView(null)).
- 종류 목록 = `(view?.policies ?? []).filter(p => normalizeLeaveType(p.code) === null || isRequestableLeaveType(p.code))`(지금 :25 기준 그대로).
  - 법정(`p.accrual === 'STATUTORY_ANNUAL'` 이면 `view.annual`, `'STATUTORY_MONTHLY'` 면 `monthly`, 그 버킷의 `policy_id === p.id` 일 때) option 글자 = `${p.name} · ${t('남은')} ${formatDaysAndHours(bucket.available_hours)}`. 그 밖은 `p.name`.
  - `<label htmlFor={policyIdId}>{t('휴가 종류')}</label><select id=...>` + 첫 option `t('선택하세요')`.
  - 목록이 0개이고 view 가 있으면 `<p>{t('신청할 수 있는 휴가 종류가 없습니다. 인사 담당에게 문의하세요.')}</p>`.
- 날짜: `<label>` 로 감싼 `type="date"` 둘(t('시작일')·t('종료일')), 종료 `min={start}`.
  - 시작을 바꾸면: 종료가 비었거나 `end < 새 시작` 이면 종료 = 새 시작.
  - 시작 또는 종료가 바뀐 직후(둘 다 YYYY-MM-DD 이고 end >= start 일 때) `const n = suggestedHours(s, e); setHours(n > 0 ? String(n) : '')`. 바뀐 값으로 바로 계산한다(useEffect 로 미루지 않는다).
  - `start && end && suggestedHours(start, end) === 0` 이면 `<p>{t('고른 기간에 평일이 없습니다.')}</p>`.
- 사용 시간: `<label>{t('사용 시간')}<input type="number" min="1" step="1" inputMode="numeric" .../></label>`. `start === end` 이고 둘 다 있으면 버튼 t('반차 4시간')(→'4')·t('하루 8시간')(→'8'), `type="button"`, `min-h-[44px]`.
- 고른 종류가 법정(위 bucket 있음)이면:
  - `<p>{t('하루는 1~8시간, 여러 날은 8시간 단위입니다. 주말·공휴일은 빼고 입력하세요.')}</p>`
  - hours 가 숫자면 `<p>{`${t('신청 후 남는 시간(예상)')} ${formatDaysAndHours(bucket.available_hours - Number(hours))}`}</p>`
  - 그 값이 0 미만이면 `<p>{t('남은 연차보다 많습니다')}</p>`(제출은 막지 않는다).
- 제출(`<form onSubmit>` → `event.preventDefault()`): body `{ leave_policy_id: policyId, starts_on: start, ends_on: end, units: String(Number(hours)) }` 키 4개.
  `await v2Mutate('/api/v2/hr/me/leave-requests', { method: 'POST', body: JSON.stringify(body), headers: { 'Idempotency-Key': key }, companyId: scope.context.companyId, branchId: scope.context.branchId }, { retries: 1 })`.
  - 성공: `toast.success(t('신청했습니다. 승인 전까지 제출 상태입니다.'))`(`import { toast } from 'sonner'`) → `setKey(crypto.randomUUID())` → `onSubmit(body)` → `onClose()`.
  - 실패: `setError(leaveErrorText(t, err instanceof V2Error ? err.code : null))`, 입력 유지, 같은 key 유지. finally sending=false.
  - 신청 버튼 `type="submit"` 글자 t('신청'), disabled = `sending || !scope.context.enabled || !policyId || !start || !end || !(Number(hours) >= 1)` 또는 종류 0개.
- 오류 표시: 제목 바로 아래 한 곳 `{error && <p role="alert">{error}</p>}`. 잔여 조회 실패(balance.errorCode)면 같은 자리에 `leaveErrorText(t, balance.errorCode)`.
- 겉: `<ModalPortal><div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center"><div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-h-dvh overflow-y-auto bg-white dark:bg-neutral-900 p-4 sm:max-w-md sm:rounded-xl"><form ...>` 제목 `<h2 id={titleId}>{t('휴가 신청')}</h2>`. 첫 입력(select)에 `autoFocus`. 버튼 줄 `sticky bottom-0 bg-white dark:bg-neutral-900`: 신청 · `<button type="button" onClick={onClose}>{t('닫기')}</button>`, 둘 다 `min-h-[44px]`. Esc(keydown 'Escape') → onClose.
- 파일 199줄 이하.

### §3 src/components/approval/ApprovalFormModal.tsx
- :98 `        mode="submit"` 한 줄만 지운다. 다른 줄 불변.

### §4 확인·보고·커밋
- verify 를 포그라운드로 끝까지 돌려 exit 0. 실패하면 구현을 고치고 다시. §1 의 단언은 바꾸지 않는다.
- REPORT_PGR167-R.md: §1 실패 확인 it 이름, 각 § 결과, verify 마지막 20줄.

## 허용
- HrLeaveFormModal.tsx 통째로 다시 쓰기, hrLeaveSubmit.ui.test.tsx 통째로 바꾸기, §1-b·§1-c 에 적은 줄만 바꾸기, ApprovalFormModal.tsx:98 한 줄 지우기.
- 커밋:
git commit -m "feat(hr): PGR167-R 휴가 신청 창 — 본인 신청 하나로, PG 잔여 종류·남은 시간, 사용 시간 다시 제안, 반차·하루, 창마다 멱등 키, code 별 오류 문구"

## 금지
- owns 밖 수정 금지. 특히 src/components/hr/__tests__/hrTestSupport.ts:19-59(공용 목), src/components/hr/HrLeaveTab.tsx(레인 A), src/app/[lang]/hr/components/HrModals.tsx:7-8, src/hooks/hr/useLeaveBalance.ts·src/lib/hr/*.ts(레인 F 산출물), src/locales/*.json(ko.json 에 없는 문구를 써야 할 때는 REPORT 에 적고 멈춘다).
- hrLeave.ui.test.tsx:33-43 전이 시험 수정 금지. §1 단언·기대값 변경·삭제·skip·timeout 변경 금지.
- 신청 본문에 employee_id 넣기 금지, `/api/v2/r/leave-requests` 로 쓰기 금지(초안 경로 제거). 단위 판정을 화면에서 막기 금지(서버 LEAVE_UNITS_INVALID).
- 서버 message 를 화면에 보이기 금지, `t(변수)` 금지, `new Date().toISOString()` 로 오늘 만들기 금지(kst-guard).
