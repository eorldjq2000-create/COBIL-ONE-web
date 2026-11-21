---
intent: "PGR167-B: 직원별 연차(LeaveSummaryCards)와 조정 창(LeaveAdjustModal)을 만든다 — 직원 고르기·기준일 → PG 잔여 카드(admin), 원장 목록(발생·사용·조정·사용 되돌림, 사유), 연차 조정(종류 라디오·날짜·정수 시간·사유, 조정 후 예상, 음수 확인, 저장 → leave-adjustments). 설계 docs/design/pg-leave-h/SPEC.md §3 M1·M2, FLOW §3, WIREFRAME M1·M2"
design: docs/design/pg-leave-h/SPEC.md
risk: medium
bundle: "설계 SPEC §7 레인표대로 화면 컴포넌트별로 나눈 병렬 레인 — 묶으면 다른 레인과 owns 가 겹친다"
base: "afd6d7d7"
owns:
  - src/components/hr/LeaveSummaryCards.tsx
  - src/components/hr/leave/LeaveAdjustModal.tsx
  - src/components/hr/__tests__/leaveSummary.ui.test.tsx
  - REPORT_PGR167-B.md
owns_source: "클로드 확인(11-21, 기준 PGR167-F 병합 위). src/components/hr/LeaveSummaryCards.tsx(24줄): :8 props {totalAllocatedHours?,usedHours?,usedSickDays?,targetUid?}, :9-10 ledgerSchema, :12 default export, :14 useHrRows employees, :15-16 targetUid ?? memberId 로 직원 고름, :17 useHrRows leave-ledgers {employee_id}, :21 원 event_type·'단위' 를 그대로 보임, :22 HrPending '잔여 조정'. 호출부 1곳 src/components/hr/HrLeaveTab.tsx:9·:37(레인 A 가 '직원별 연차' 보조 탭에서 ‹LeaveSummaryCards /→ 로 부름 — props 없이). 원장 자원 src/server/resources/domains/hr_approval_hr2.ts:49-58 listColumns employee_id·leave_policy_id·event_date·units·event_type·source_type·reversal_of_id·reason, filters employee_id. 조정 서버 src/app/api/v2/hr/leave-adjustments/route.ts POST 201, 입력 src/server/hr/leave/adjust.ts:10-16 {employee_id uuid, accrual STATUTORY_ANNUAL/STATUTORY_MONTHLY, event_date, hours int -2000~2000 ≠0, reason text(500)} strict. 잔여 훅 src/hooks/hr/useLeaveBalance.ts useLeaveBalance({employeeId,asOf,enabled}) → /api/v2/hr/leave-balance?employee_id=+as_of= , {data:LeaveBalanceView{mode,today,annual,monthly(BucketBalance{balance_hours,period_start,period_end})},loading,errorCode,refetch}, formatDaysAndHours. 카드 src/components/hr/leave/LeaveBalanceCards.tsx:104 named export LeaveBalanceCards({view, admin}). 직원 스키마 src/hooks/hr/useHrRows.ts:11-14 employeeSchema(id,name,member_id), :17 useHrRows(resource, schema, filters, active). 오류 문구 src/lib/hr/leaveErrorText.ts leaveErrorText(t, code), V2Error src/lib/v2/errors.ts. 쓰기 src/lib/v2/client.ts:134 v2Mutate(path, init{method,body,headers,companyId,branchId}, {retries}). 범위 src/hooks/hr/useHrScope.ts. 모달 src/components/common/ModalPortal.tsx(default export). 시험 목 src/components/hr/__tests__/hrTestSupport.ts:19-59 network()(공용 — 안 고침), 고정 자료 src/components/hr/__tests__/hrFixtures.ts:14-15 employees 홍직원(employeeId, memberId)·:43-44 leave-ledgers ACCRUAL 12.0000."
tests_checked:
  - "src/components/hr/__tests__/hrLeave.ui.test.tsx:33-43 — HrLeaveTab 전이 시험, 이 레인 변경과 무관하게 통과"
verify: npx vitest run -c vitest.ui.config.mts src/components/hr/__tests__/leaveSummary.ui.test.tsx src/components/hr/__tests__/hrLeave.ui.test.tsx && npx tsc --noEmit -p tsconfig.json && npm run check-i18n && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR167-B — 직원별 연차·조정

## 할 일

### §1 실패하는 시험 먼저 — src/components/hr/__tests__/leaveSummary.ui.test.tsx 를 그대로 만든다
만든 뒤 §2 전에 `npx vitest run -c vitest.ui.config.mts src/components/hr/__tests__/leaveSummary.ui.test.tsx` 로 실패를 확인하고 REPORT 에 실패한 it 이름을 적는다.
```tsx
import './hrTestSupport';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { network } from './hrTestSupport';
import { employeeId, id, memberId, projectId } from './hrFixtures';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
vi.mock('../leave/LeaveBalanceCards', () => ({
  LeaveBalanceCards: (props: { view: { employee_id: string; as_of: string }; admin?: boolean }) =>
    <p>{`카드 ${props.view.employee_id} ${props.view.as_of} ${String(props.admin)}`}</p>,
}));

import LeaveSummaryCards from '../LeaveSummaryCards';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const bucket = (balance: number) => ({ policy_id: projectId, allocated_hours: 0, adjusted_hours: 0, used_hours: 0, pending_hours: 0,
  balance_hours: balance, available_hours: balance, period_start: '2026-01-01', period_end: '2026-12-31' });
const view = (asOf: string, mode = 'HIRE_DATE') => ({ employee_id: employeeId, as_of: asOf, today: '2026-11-21', mode, hired_on: '2025-01-01',
  last_day: null, last_day_source: null, contract_expired: false, mismatch: false, holidays_unavailable: false,
  monthly: bucket(8), annual: bucket(16), grants: [] });

function api(opts: { mode?: string; adjust?: number; code?: string } = {}) {
  const net = network();
  net.rows['leave-ledgers'] = [
    { ...net.rows['leave-ledgers'][0], event_date: '2026-11-01', units: '120.0000', event_type: 'ACCRUAL', reversal_of_id: null, reason: null },
    { ...net.rows['leave-ledgers'][0], id: '99999999-9999-4999-8999-999999999991', event_date: '2026-11-05', units: '-8.0000', event_type: 'USE', reversal_of_id: null, reason: null },
    { ...net.rows['leave-ledgers'][0], id: '99999999-9999-4999-8999-999999999992', event_date: '2026-11-06', units: '8.0000', event_type: 'USE', reversal_of_id: id, reason: null },
    { ...net.rows['leave-ledgers'][0], id: '99999999-9999-4999-8999-999999999993', event_date: '2026-11-07', units: '4.0000', event_type: 'ADJUST', reversal_of_id: null, reason: '포상' },
  ];
  const balance = vi.fn(async (url: string) => {
    const asOf = new URL(url, 'https://example.test').searchParams.get('as_of') ?? '2026-11-21';
    return Response.json(view(asOf, opts.mode));
  });
  const adjust = vi.fn(async (_url: string, _init?: RequestInit) => (opts.adjust ?? 201) < 400
    ? Response.json({ id: 'adj-1' }, { status: 201 })
    : Response.json({ error: { code: opts.code ?? 'LEAVE_ADJUST_SELF_FORBIDDEN' } }, { status: opts.adjust }));
  vi.stubGlobal('fetch', vi.fn(async (path: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(path), 'https://example.test');
    if (url.pathname === '/api/v2/hr/leave-balance') return balance(url.pathname + url.search);
    if (url.pathname === '/api/v2/hr/leave-adjustments') return adjust(url.pathname, init);
    return net.fetcher(path, init);
  }));
  return { net, balance, adjust };
}
const choose = async () => {
  await screen.findByRole('option', { name: '홍직원' });
  fireEvent.change(screen.getByLabelText('직원'), { target: { value: employeeId } });
  await screen.findByText(`카드 ${employeeId} 2026-11-21 true`);
};
const openAdjust = async () => {
  await choose();
  fireEvent.click(screen.getByRole('button', { name: '연차 조정' }));
  return screen.findByRole('dialog', { name: '연차 조정' });
};

it('직원을 고르기 전에는 잔여를 부르지 않고 안내, 고르면 관리자 카드와 원장 목록', async () => {
  const { balance } = api();
  render(<LeaveSummaryCards />);
  expect(await screen.findByText('직원을 선택하세요')).toBeTruthy();
  expect(balance).not.toHaveBeenCalled();
  expect((screen.getByRole('button', { name: '연차 조정' }) as HTMLButtonElement).disabled).toBe(true);
  await choose();
  expect(balance.mock.calls[0][0]).toBe(`/api/v2/hr/leave-balance?employee_id=${employeeId}`);
  const list = await screen.findByRole('list', { name: '휴가 원장' });
  const rows = within(list).getAllByRole('listitem').map(item => item.textContent);
  expect(rows).toEqual([
    '2026-11-01발생15일', '2026-11-05사용-1일', '2026-11-06사용 되돌림1일', '2026-11-07조정4시간포상',
  ]);
});

it('기준일을 바꾸면 그 날로 다시 조회한다', async () => {
  const { balance } = api();
  render(<LeaveSummaryCards />);
  await choose();
  fireEvent.change(screen.getByLabelText('기준일'), { target: { value: '2026-12-31' } });
  expect(await screen.findByText(`카드 ${employeeId} 2026-12-31 true`)).toBeTruthy();
  expect(balance.mock.calls.map(call => call[0])).toContain(`/api/v2/hr/leave-balance?employee_id=${employeeId}&as_of=2026-12-31`);
});

it('targetUid 가 오면 그 member 의 직원을 먼저 고른다', async () => {
  api();
  render(<LeaveSummaryCards targetUid={memberId} />);
  expect(await screen.findByText(`카드 ${employeeId} 2026-11-21 true`)).toBeTruthy();
});

it('연차 자동 계산이 꺼져(OFF) 있으면 연차 조정 버튼은 비활성', async () => {
  api({ mode: 'OFF' });
  render(<LeaveSummaryCards />);
  await choose();
  expect((screen.getByRole('button', { name: '연차 조정' }) as HTMLButtonElement).disabled).toBe(true);
});

it('조정 창: 종류 라디오·고지, 조정 후 예상, 저장은 숫자 hours 로 한 번 보내고 토스트·재조회', async () => {
  const { adjust, balance } = api();
  render(<LeaveSummaryCards />);
  const dialog = await openAdjust();
  expect(within(dialog).getByRole('group', { name: '종류' })).toBeTruthy();
  expect(within(dialog).getByText('연차는 법정 기준만큼 자동으로 생깁니다. 더 주는 것은 조정으로 합니다.')).toBeTruthy();
  expect(within(dialog).getByText('저장한 조정은 지울 수 없습니다. 되돌리려면 반대 부호로 다시 조정하세요.')).toBeTruthy();
  expect((within(dialog).getByLabelText('날짜') as HTMLInputElement).value).toBe('2026-11-21');
  const save = within(dialog).getByRole('button', { name: '조정 저장' }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText('시간'), { target: { value: '8' } });
  expect(await within(dialog).findByText('조정 후 남는 연차(예상) 3일')).toBeTruthy();
  fireEvent.change(within(dialog).getByLabelText('사유'), { target: { value: '  포상 휴가  ' } });
  const before = balance.mock.calls.length;
  fireEvent.click(save);
  await waitFor(() => expect(adjust).toHaveBeenCalledTimes(1));
  const init = adjust.mock.calls[0][1];
  expect(init?.method).toBe('POST');
  expect(JSON.parse(String(init?.body))).toEqual({
    employee_id: employeeId, accrual: 'STATUTORY_ANNUAL', event_date: '2026-11-21', hours: 8, reason: '포상 휴가',
  });
  expect(new Headers(init?.headers).get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('조정했습니다.'));
  expect(screen.queryByRole('dialog', { name: '연차 조정' })).toBeNull();
  await waitFor(() => expect(balance.mock.calls.length).toBeGreaterThan(before));
});

it('월차를 고르면 월차 잔여로 예상, 음수가 되면 경고와 확인 체크를 해야 저장', async () => {
  api();
  render(<LeaveSummaryCards />);
  const dialog = await openAdjust();
  fireEvent.click(within(dialog).getByRole('radio', { name: '월차' }));
  fireEvent.change(within(dialog).getByLabelText('시간'), { target: { value: '-16' } });
  fireEvent.change(within(dialog).getByLabelText('사유'), { target: { value: '정정' } });
  expect(await within(dialog).findByText('조정 후 남는 연차(예상) -1일')).toBeTruthy();
  expect(within(dialog).getByText('조정 후 연차가 음수가 됩니다.')).toBeTruthy();
  const save = within(dialog).getByRole('button', { name: '조정 저장' }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.click(within(dialog).getByLabelText('음수가 되는 것을 확인했습니다'));
  expect(save.disabled).toBe(false);
});

it('시간 0·소수·사유 공백이면 저장 비활성', async () => {
  api();
  render(<LeaveSummaryCards />);
  const dialog = await openAdjust();
  const save = within(dialog).getByRole('button', { name: '조정 저장' }) as HTMLButtonElement;
  fireEvent.change(within(dialog).getByLabelText('사유'), { target: { value: '   ' } });
  fireEvent.change(within(dialog).getByLabelText('시간'), { target: { value: '4' } });
  expect(save.disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText('사유'), { target: { value: '정정' } });
  fireEvent.change(within(dialog).getByLabelText('시간'), { target: { value: '0' } });
  expect(save.disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText('시간'), { target: { value: '1.5' } });
  expect(save.disabled).toBe(true);
});

it('저장이 거부되면 창 안에 code 문구, 창 유지, 다시 누르면 같은 멱등 키', async () => {
  const { adjust } = api({ adjust: 403, code: 'LEAVE_ADJUST_SELF_FORBIDDEN' });
  render(<LeaveSummaryCards />);
  const dialog = await openAdjust();
  fireEvent.change(within(dialog).getByLabelText('시간'), { target: { value: '8' } });
  fireEvent.change(within(dialog).getByLabelText('사유'), { target: { value: '포상' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '조정 저장' }));
  expect((await within(dialog).findByRole('alert')).textContent).toBe('본인 연차는 직접 조정할 수 없습니다. 다른 인사 담당에게 요청하세요.');
  fireEvent.click(within(dialog).getByRole('button', { name: '조정 저장' }));
  await waitFor(() => expect(adjust).toHaveBeenCalledTimes(2));
  const key = (n: number) => new Headers(adjust.mock.calls[n][1]?.headers).get('Idempotency-Key');
  expect(key(1)).toBe(key(0));
  expect(toast.success).not.toHaveBeenCalled();
});
```

### §2 src/components/hr/LeaveSummaryCards.tsx 다시 쓰기 (default export 유지, props 는 `{ targetUid?: string }` 만 — 지금 :8 의 안 쓰는 세 개는 지운다. 호출부 HrLeaveTab 은 props 없이 부른다)
- `const employees = useHrRows('employees', employeeSchema);` 상태 `employeeId`(초기 ''), `asOf`(초기 ''), `adjustOpen`(false).
- targetUid: `useEffect` 로 `employees.data` 가 오고 employeeId 가 '' 이고 targetUid 가 있으면 `employees.data.find(e => e.member_id === targetUid)?.id` 를 고른다.
- 직원: `<label>{t('직원')}<select value={employeeId}>` + 첫 option value '' 글자 t('직원을 선택하세요') + 직원마다 `<option value={e.id}>{e.name}</option>`. employeeId 가 '' 이면 select 아래 `<p>{t('직원을 선택하세요')}</p>`.
- 기준일: `<label>{t('기준일')}<input type="date" value={asOf} />`. 넘길 값은 `/^\d{4}-\d{2}-\d{2}$/.test(asOf) ? asOf : undefined`.
- 잔여: `const balance = useLeaveBalance({ employeeId: employeeId || undefined, asOf: 넘길 값, enabled: Boolean(employeeId) });` — employeeId 가 없으면 부르지 않는다(useLeaveBalance 는 employeeId 가 없으면 본인 경로로 가므로 enabled:false 가 꼭 필요).
  - `balance.data` 면 `<LeaveBalanceCards view={balance.data} admin />`. balance.loading 이면 `<p>{t('불러오는 중')}</p>`. balance.errorCode 면 `<p role="alert">{leaveErrorText(t, balance.errorCode)}</p>` + `<button onClick={() => void balance.refetch()}>{t('다시 시도')}</button>`.
- 원장: `useHrRows('leave-ledgers', ledgerSchema, { employee_id: employeeId }, Boolean(employeeId))`. ledgerSchema 는 :9-10 에 `reason: z.string().nullish()` 를 더한다.
  - `<h3 id={ledgerTitleId}>{t('휴가 원장')}</h3><ul aria-labelledby={ledgerTitleId}>` 행마다 `<li>` 안에 칸마다 `<span>`(공백 글자 없이): event_date · 구분 · `formatDaysAndHours(Number(units))` · reason(있을 때만 span).
  - 구분: reversal_of_id 가 있으면 t('사용 되돌림'), 아니면 ACCRUAL→t('발생'), USE→t('사용'), ADJUST→t('조정'), 그 밖은 event_type 그대로.
  - 0건(직원 고름)이면 `<p>{t('원장 기록이 없습니다.')}</p>`. 원장 실패면 leaveErrorText(t, code) 를 role="alert".
- 버튼: `<button type="button" disabled={!employeeId || !balance.data || balance.data.mode === 'OFF'} className="min-h-[44px]">{t('연차 조정')}</button>` → adjustOpen=true.
- `<LeaveAdjustModal isOpen={adjustOpen} employee={{ id: employeeId, name: 고른 직원 이름 }} defaultDate={asOf 넘길 값 ?? balance.data?.today ?? ''} onClose={() => setAdjustOpen(false)} onSaved={async () => { setAdjustOpen(false); toast.success(t('조정했습니다.')); await balance.refetch(); await ledgers.refetch(); }} />`
- 지금 :22 HrPending 줄과 import 는 지운다(조정이 생겼으므로). 파일 199줄 이하.

### §3 src/components/hr/leave/LeaveAdjustModal.tsx 새로 ('use client', named export `LeaveAdjustModal`)
- props `{ isOpen: boolean; employee: { id: string; name: string }; defaultDate: string; onClose: () => void; onSaved: () => void | Promise<void> }`. isOpen false 면 훅만 부르고 null.
- 열릴 때(`useEffect` [isOpen]) 초기화: accrual 'STATUTORY_ANNUAL', date = defaultDate, hours '', reason '', confirm false, error null, key = crypto.randomUUID().
- 잔여: `useLeaveBalance({ employeeId: employee.id, asOf: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined, enabled: isOpen && Boolean(employee.id) })`. 고른 버킷 = accrual 이 ANNUAL 이면 data.annual, MONTHLY 면 data.monthly.
- 마크업: `<ModalPortal>` → `<div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40">` → `<div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-h-dvh overflow-y-auto bg-white dark:bg-neutral-900 p-4 sm:max-w-md sm:rounded-xl">`.
  - `<h2 id={titleId}>{t('연차 조정')}</h2><p>{employee.name}</p>`, error 면 `<p role="alert">{error}</p>`.
  - `<p>{t('연차는 법정 기준만큼 자동으로 생깁니다. 더 주는 것은 조정으로 합니다.')}</p>` · `<p>{t('저장한 조정은 지울 수 없습니다. 되돌리려면 반대 부호로 다시 조정하세요.')}</p>`.
  - `<fieldset><legend>{t('종류')}</legend>` 라디오 둘: `<label><input type="radio" name={groupName} checked=... autoFocus(연차 쪽) />{t('연차')}</label>` · `{t('월차')}`.
  - `<label>{t('날짜')}<input type="date" value={date} /></label>`.
  - `<label>{t('시간')}<input type="number" step="1" min="-2000" max="2000" inputMode="numeric" value={hours} /></label>` + `<p>{t('빼려면 음수, 더하려면 양수로 입력하세요.')}</p>`.
  - 버킷이 있으면 `<p>{t('사용 기간')} {bucket.period_start ?? '-'} ~ {bucket.period_end ?? '-'}</p>`, 시간이 정수이면 `<p>{`${t('조정 후 남는 연차(예상)')} ${formatDaysAndHours(bucket.balance_hours + Number(hours))}`}</p>`.
  - 예상 < 0 이면 `<p role="status">{t('조정 후 연차가 음수가 됩니다.')}</p>` + `<label><input type="checkbox" checked={confirm} />{t('음수가 되는 것을 확인했습니다')}</label>`.
  - `<label>{t('사유')}<textarea maxLength={500} value={reason} /></label>` + `<span>{reason.trim().length}/500</span>`.
  - 버튼 줄 `sticky bottom-0 bg-white dark:bg-neutral-900`: `<button type="button" disabled={!ok} className="min-h-[44px]">{t('조정 저장')}</button>` · `<button type="button" onClick={onClose} className="min-h-[44px]">{t('닫기')}</button>`. Esc → onClose.
- ok = `Number.isInteger(Number(hours)) && hours.trim() !== '' && Number(hours) !== 0 && Math.abs(Number(hours)) <= 2000 && reason.trim().length >= 1 && /^\d{4}-\d{2}-\d{2}$/.test(date) && (예상 >= 0 || confirm) && !sending`.
- 저장: `await v2Mutate('/api/v2/hr/leave-adjustments', { method: 'POST', body: JSON.stringify({ employee_id: employee.id, accrual, event_date: date, hours: Number(hours), reason: reason.trim() }), headers: { 'Idempotency-Key': key }, companyId: scope.context.companyId, branchId: scope.context.branchId }, { retries: 1 })`(scope = useHrScope()). 성공 → `await onSaved()`. 실패 → `setError(leaveErrorText(t, err instanceof V2Error ? err.code : null))`, 창·입력·key 유지.
- 파일 199줄 이하.

### §4 확인·보고·커밋
- verify 를 포그라운드로 끝까지 돌려 exit 0. 실패하면 구현을 고치고 다시. §1 단언은 바꾸지 않는다.
- REPORT_PGR167-B.md: §1 실패 확인 it 이름, 각 § 결과, verify 마지막 20줄.

## 허용
- LeaveSummaryCards.tsx 통째로 다시 쓰기(default export 유지), 새 파일 leave/LeaveAdjustModal.tsx·leaveSummary.ui.test.tsx 만들기.
- 커밋:
git commit -m "feat(hr): PGR167-B 직원별 연차·조정 — 직원·기준일 잔여 카드, 원장 구분·사유, 조정 창(종류·날짜·정수 시간·사유·예상·음수 확인)"

## 금지
- owns 밖 수정 금지. 특히 src/components/hr/HrLeaveTab.tsx(레인 A), src/components/hr/leave/LeaveBalanceCards.tsx·src/hooks/hr/useLeaveBalance.ts·src/lib/hr/*.ts(레인 F 산출물), src/components/hr/__tests__/hrTestSupport.ts:19-59(공용 목), src/locales/*.json(ko.json 에 없는 문구를 써야 할 때는 REPORT 에 적고 멈춘다).
- 직원을 고르지 않았을 때 useLeaveBalance 를 enabled 로 부르기 금지(본인 경로 /api/v2/hr/me/leave-balance 로 새어 나감). 조정 본문 hours 를 문자열로 보내기 금지(src/server/hr/leave/adjust.ts:14 z.number().int()).
- §1 단언·기대값 변경·삭제·skip·timeout 변경 금지. 서버 message 화면 표시 금지, `t(변수)` 금지, `new Date().toISOString()` 로 오늘 만들기 금지(기본 날짜는 응답 today).
