---
intent: "PGR167-E: 직원 본인 연차 화면 /[lang]/hr/my-leave 를 만든다 — 보조 탭 '내 연차'(PG 잔여 카드·기준일·휴가 신청 버튼)와 '내 신청'(본인 신청 목록·제출 행 철회). 인사 권한 없는 직원도 들어오도록 HrLayoutGate 본인용 예외에 my-leave 를 더하고, 메뉴는 결재 모듈 항목(사원 기본 허용 canViewApproval)으로 등록해 인사 > 근태·휴가 묶음에 보인다. 설계 docs/design/pg-leave-h/SPEC.md §0 W3·§3 E1·E3, FLOW §1·§2, WIREFRAME E1·E3"
design: docs/design/pg-leave-h/SPEC.md
risk: medium
base: "afd6d7d7"
owns:
  - src/app/[lang]/hr/my-leave/page.tsx
  - src/components/hr/leave/MyLeaveClient.tsx
  - src/components/hr/leave/MyLeaveRequests.tsx
  - src/app/[lang]/hr/HrLayoutGate.tsx
  - src/data/erpModules/business.ts
  - src/data/erpModules/categories.ts
  - src/data/erpModules/categories.test.ts
  - src/components/topnav/topNavBreadcrumb.ts
  - src/components/hr/__tests__/myLeave.ui.test.tsx
  - src/app/[lang]/hr/__tests__/hrLayoutGate.ui.test.tsx
  - REPORT_PGR167-E.md
owns_source: "클로드 확인(11-21, 기준 PGR167-F 병합 위). HrLayoutGate src/app/[lang]/hr/HrLayoutGate.tsx:9-11 정규식 (?:contracts/mbo/wbs-timesheet) 두 줄, 아니면 :18 RoleGuard requiredPermission canViewHR. 메뉴 src/data/erpModules/business.ts:87 hr 모듈 permissionKey canViewHR(사원은 잠김), :123 approval 모듈 canViewApproval(src/utils/permissions/viewPermissions.ts:28 minLevel 1 = 사원 기본 허용), :133 approval appr-group-1 마지막 항목 enterprise. 카테고리 src/data/erpModules/categories.ts:104 cat-hr attendance 묶음 ['hr','leave'] 줄, 출처 쌍은 한 번씩만(categories.test.ts:33·46·47 toBe(92) — 항목을 하나 더하므로 93). 빵부스러기 src/components/topnav/topNavBreadcrumb.ts:103 '/hr/contracts' 줄(시험 src/components/__tests__/TopNavBrand.ui.test.tsx 는 my-leave 를 안 봄). 본인 API src/app/api/v2/hr/me/leave-requests/route.ts:36-45 GET 은 {rows:[{id,document_no,leave_policy_id,starts_on,ends_on,units(문자열 '8.0000'),status,cancelled,display_status}]} 최대 50, src/app/api/v2/hr/me/leave-requests/[id]/cancel/route.ts:11-26 POST {} → 200, 404 NOT_FOUND, 409 INVALID_STATE. 공통(F) src/hooks/hr/useLeaveBalance.ts useLeaveBalance·LeaveBalanceView·LeavePolicyOption·formatDaysAndHours, src/components/hr/leave/LeaveBalanceCards.tsx, src/lib/hr/leaveErrorText.ts, src/lib/hr/leaveDisplay.ts leaveStatusLabel. 신청 창 src/components/hr/HrLeaveFormModal.tsx named export HrLeaveFormModal props {isOpen,onClose,onSubmit(data)} — 레인 R 이 다시 쓰므로 이 레인 시험은 목으로 대신한다. 쓰기 src/lib/v2/client.ts:134 v2Mutate(path,{method,body,companyId,branchId}) 가 Idempotency-Key 를 넣는다(:27-34), 재시도는 408·429·5xx 만(:142). 확인 src/components/common/confirm/useConfirm.ts:13 useConfirm() → (options:{message,danger?}) => Promise<boolean>. 범위 src/hooks/hr/useHrScope.ts context{companyId,branchId,enabled}. 모달 포털 src/components/common/ModalPortal.tsx."
tests_checked:
  - "src/data/erpModules/activeCategory.test.ts — /hr/staff/9 → personnel 묶음, my-leave 를 더해도 그대로 통과해야 한다"
  - "src/components/__tests__/TopNavBrand.ui.test.tsx — getBreadcrumb 기존 갈래를 바꾸지 않는다"
  - "src/data/erpModules/menuLinks.*.test.ts — 기존 href 를 지우지 않는다"
verify: npx vitest run src/data/erpModules/categories.test.ts src/data/erpModules/activeCategory.test.ts && npx vitest run -c vitest.ui.config.mts src/components/hr/__tests__/myLeave.ui.test.tsx "src/app/[lang]/hr/__tests__/hrLayoutGate.ui.test.tsx" src/components/__tests__/TopNavBrand.ui.test.tsx && npx tsc --noEmit -p tsconfig.json && npm run check-i18n && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR167-E — 직원 본인 연차 화면

## 할 일

### §1 실패하는 시험 먼저 — 아래 두 시험 파일을 그대로 만들고, categories.test.ts 를 §1-c 대로 고친다
만든 뒤 §2 전에 verify 의 두 vitest 명령을 한 번 돌려 실패를 확인하고 REPORT 에 실패한 it 이름을 적는다.

#### §1-a src/components/hr/__tests__/myLeave.ui.test.tsx
```tsx
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const companyId = '11111111-1111-4111-8111-111111111111';
const branchId = '22222222-2222-4222-8222-222222222222';
const employeeId = '44444444-4444-4444-8444-444444444444';
const policyId = '55555555-5555-4555-8555-555555555555';
const reqSubmitted = '66666666-6666-4666-8666-666666666661';
const ui = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() }, confirm: vi.fn(async (_o: unknown) => true) }));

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
vi.mock('sonner', () => ({ toast: ui.toast }));
vi.mock('@/components/common/confirm/useConfirm', () => ({ useConfirm: () => ui.confirm, default: () => ui.confirm }));
vi.mock('@/components/hr/HrLeaveFormModal', () => ({
  HrLeaveFormModal: (props: { isOpen: boolean; onClose: () => void; onSubmit: (data: unknown) => void }) => (props.isOpen
    ? <div role="dialog" aria-label="신청 창 목"><button type="button" onClick={() => { props.onSubmit({}); props.onClose(); }}>목 신청 완료</button></div>
    : null),
}));

import MyLeaveClient from '../leave/MyLeaveClient';

const bucket = { policy_id: policyId, allocated_hours: 120, adjusted_hours: 0, used_hours: 20, pending_hours: 8,
  balance_hours: 100, available_hours: 92, period_start: '2026-03-01', period_end: '2027-02-28' };
const balance = { employee_id: employeeId, as_of: '2026-11-21', today: '2026-11-21', mode: 'HIRE_DATE', hired_on: '2025-03-01',
  last_day: null, last_day_source: null, contract_expired: false, mismatch: false, holidays_unavailable: false,
  annual: bucket, monthly: null, grants: [], policies: [{ id: policyId, code: 'ANNUAL', name: '연차휴가', accrual: 'STATUTORY_ANNUAL' }] };
const rows = [
  { id: reqSubmitted, document_no: 'LR-0012', leave_policy_id: policyId, starts_on: '2026-12-01', ends_on: '2026-12-01',
    units: '8.0000', status: 'SUBMITTED', cancelled: false, display_status: 'SUBMITTED' },
  { id: '66666666-6666-4666-8666-666666666662', document_no: 'LR-0009', leave_policy_id: policyId, starts_on: '2026-11-10',
    ends_on: '2026-11-10', units: '4.0000', status: 'APPROVED', cancelled: false, display_status: 'APPROVED' },
  { id: '66666666-6666-4666-8666-666666666663', document_no: 'LR-0005', leave_policy_id: '77777777-7777-4777-8777-777777777777',
    starts_on: '2026-10-02', ends_on: '2026-10-05', units: '16.0000', status: 'CANCELLED', cancelled: false, display_status: 'WITHDRAWN' },
];

type Call = { method: string; path: string; search: URLSearchParams; init: RequestInit };
let calls: Call[] = [];
let listRows: unknown[] = rows;
let balanceReply: { status: number; body: unknown } = { status: 200, body: balance };
let cancelReply: { status: number; body: unknown } = { status: 200, body: { id: reqSubmitted, status: 'CANCELLED' } };
const count = (method: string, path: string) => calls.filter(c => c.method === method && c.path === path).length;

beforeEach(() => {
  calls = []; listRows = rows;
  balanceReply = { status: 200, body: balance };
  cancelReply = { status: 200, body: { id: reqSubmitted, status: 'CANCELLED' } };
  vi.stubGlobal('fetch', vi.fn(async (input: unknown, init: RequestInit = {}) => {
    const url = new URL(String(input), 'https://example.test');
    const method = (init.method ?? 'GET').toUpperCase();
    calls.push({ method, path: url.pathname, search: url.searchParams, init });
    if (url.pathname === '/api/v2/hr/me/leave-balance') return Response.json(balanceReply.body, { status: balanceReply.status });
    if (url.pathname === '/api/v2/hr/me/leave-requests' && method === 'GET') return Response.json({ rows: listRows });
    if (url.pathname.endsWith('/cancel') && method === 'POST') return Response.json(cancelReply.body, { status: cancelReply.status });
    throw new Error(`Unexpected API ${method} ${url.pathname}`);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

async function openRequests() {
  render(<MyLeaveClient />);
  await screen.findByRole('region', { name: '연차' });
  fireEvent.click(screen.getByRole('tab', { name: '내 신청' }));
  return (await screen.findByText('LR-0012')).closest('li') as HTMLElement;
}

it('열면 as_of 없이 잔여를 부르고 기준일 칸을 응답 today 로 채운다', async () => {
  render(<MyLeaveClient />);
  expect(await screen.findByRole('region', { name: '연차' })).toBeTruthy();
  const first = calls.find(c => c.path === '/api/v2/hr/me/leave-balance') as Call;
  expect(first.search.has('as_of')).toBe(false);
  expect((screen.getByLabelText('기준일') as HTMLInputElement).value).toBe('2026-11-21');
  expect(screen.getByRole('tab', { name: '내 연차' }).getAttribute('aria-selected')).toBe('true');
  expect(screen.getByRole('tab', { name: '내 신청' }).getAttribute('aria-selected')).toBe('false');
});

it('기준일을 바꾸면 그 날짜를 as_of 로 다시 부른다', async () => {
  render(<MyLeaveClient />);
  await screen.findByRole('region', { name: '연차' });
  fireEvent.change(screen.getByLabelText('기준일'), { target: { value: '2026-12-01' } });
  await waitFor(() => expect(calls.some(c => c.path === '/api/v2/hr/me/leave-balance'
    && c.search.get('as_of') === '2026-12-01')).toBe(true));
});

it('잔여 실패는 code 문구를 alert 로 보이고 서버 message 는 숨기며 다시 시도로 다시 부른다', async () => {
  balanceReply = { status: 404, body: { error: { code: 'EMPLOYEE_NOT_FOUND', message: 'RAW-SERVER-MESSAGE' } } };
  render(<MyLeaveClient />);
  expect((await screen.findByRole('alert')).textContent).toContain('직원 정보가 연결되지 않았습니다. 인사 담당에게 문의하세요.');
  expect(screen.queryByText(/RAW-SERVER-MESSAGE/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(count('GET', '/api/v2/hr/me/leave-balance')).toBe(2));
});

it('내 신청은 문서번호·종류·기간·시간·표시 상태를 보이고 제출 행에만 철회 버튼이 있다', async () => {
  const submitted = await openRequests();
  for (const text of ['연차휴가', '2026-12-01 ~ 2026-12-01', '1일', '제출']) expect(within(submitted).getByText(text)).toBeTruthy();
  expect(within(submitted).getByRole('button', { name: '철회' })).toBeTruthy();
  const approved = screen.getByText('LR-0009').closest('li') as HTMLElement;
  for (const text of ['4시간', '승인', '승인된 휴가 취소는 인사 담당에게 요청하세요.']) expect(within(approved).getByText(text)).toBeTruthy();
  expect(within(approved).queryByRole('button')).toBeNull();
  const withdrawn = screen.getByText('LR-0005').closest('li') as HTMLElement;
  for (const text of ['지난 휴가 종류', '2일', '철회']) expect(within(withdrawn).getByText(text)).toBeTruthy();
  expect(within(withdrawn).queryByRole('button')).toBeNull();
});

it('철회는 확인 뒤 본인 cancel 경로에 빈 본문·멱등 키로 보내고 목록과 잔여를 다시 읽는다', async () => {
  const submitted = await openRequests();
  fireEvent.click(within(submitted).getByRole('button', { name: '철회' }));
  await waitFor(() => expect(ui.toast.success).toHaveBeenCalledWith('철회했습니다.'));
  expect(JSON.stringify(ui.confirm.mock.calls[0])).toContain('이 신청을 철회할까요? 철회하면 다시 신청해야 합니다.');
  const post = calls.find(c => c.method === 'POST') as Call;
  expect(post.path).toBe(`/api/v2/hr/me/leave-requests/${reqSubmitted}/cancel`);
  expect(post.init.body).toBe('{}');
  const headers = new Headers(post.init.headers);
  expect(headers.get('Idempotency-Key')).toBeTruthy();
  expect(headers.get('x-company-id')).toBe(companyId);
  await waitFor(() => expect(count('GET', '/api/v2/hr/me/leave-requests')).toBe(2));
  await waitFor(() => expect(count('GET', '/api/v2/hr/me/leave-balance')).toBe(2));
});

it('확인에서 취소하면 아무것도 보내지 않는다', async () => {
  ui.confirm.mockResolvedValueOnce(false);
  const submitted = await openRequests();
  fireEvent.click(within(submitted).getByRole('button', { name: '철회' }));
  await waitFor(() => expect(ui.confirm).toHaveBeenCalledTimes(1));
  expect(calls.some(c => c.method === 'POST')).toBe(false);
});

it('철회 409 는 문구를 보이고 목록을 다시 읽는다', async () => {
  cancelReply = { status: 409, body: { error: { code: 'INVALID_STATE', message: 'RAW' } } };
  const submitted = await openRequests();
  fireEvent.click(within(submitted).getByRole('button', { name: '철회' }));
  expect((await screen.findByRole('alert')).textContent).toContain('이미 처리된 신청입니다. 목록을 새로 불러왔습니다.');
  await waitFor(() => expect(count('GET', '/api/v2/hr/me/leave-requests')).toBe(2));
  expect(ui.toast.success).not.toHaveBeenCalled();
});

it('신청이 없으면 빈 안내와 패널 안 휴가 신청 버튼을 보이고 누르면 신청 창이 열린다', async () => {
  listRows = [];
  render(<MyLeaveClient />);
  await screen.findByRole('region', { name: '연차' });
  fireEvent.click(screen.getByRole('tab', { name: '내 신청' }));
  expect(await screen.findByText('신청 내역이 없습니다.')).toBeTruthy();
  fireEvent.click(within(screen.getByRole('tabpanel')).getByRole('button', { name: '휴가 신청' }));
  expect(screen.getByRole('dialog', { name: '신청 창 목' })).toBeTruthy();
});

it('머리의 휴가 신청으로 창을 열고 신청이 끝나면 잔여를 다시 읽는다', async () => {
  render(<MyLeaveClient />);
  await screen.findByRole('region', { name: '연차' });
  fireEvent.click(screen.getByRole('button', { name: '휴가 신청' }));
  fireEvent.click(screen.getByRole('button', { name: '목 신청 완료' }));
  await waitFor(() => expect(count('GET', '/api/v2/hr/me/leave-balance')).toBe(2));
  expect(screen.queryByRole('dialog', { name: '신청 창 목' })).toBeNull();
});
```

#### §1-b src/app/[lang]/hr/__tests__/hrLayoutGate.ui.test.tsx
```tsx
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

const nav = vi.hoisted(() => ({ path: '/ko/hr/my-leave' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path }));
vi.mock('@/components/common/RoleGuard', () => ({
  default: ({ children, requiredPermission }: { children: ReactNode; requiredPermission: string }) => (
    <div data-testid="guard" data-permission={requiredPermission}>{children}</div>),
}));

import HrLayoutGate from '../HrLayoutGate';

afterEach(() => cleanup());

it.each(['/ko/hr/my-leave', '/hr/my-leave', '/en/hr/my-leave/x', '/ko/hr/contracts', '/ko/hr/wbs-timesheet'])(
  '%s 는 본인용이라 인사 권한 문을 거치지 않는다', (path) => {
    nav.path = path;
    render(<HrLayoutGate><p>본문</p></HrLayoutGate>);
    expect(screen.getByText('본문')).toBeTruthy();
    expect(screen.queryByTestId('guard')).toBeNull();
  });

it.each(['/ko/hr', '/ko/hr/payroll', '/ko/hr/my-leave-admin', '/ko/hr/xmy-leave'])('%s 는 canViewHR 문을 거친다', (path) => {
  nav.path = path;
  render(<HrLayoutGate><p>본문</p></HrLayoutGate>);
  expect(screen.getByTestId('guard').getAttribute('data-permission')).toBe('canViewHR');
});
```

#### §1-c src/data/erpModules/categories.test.ts
- :33·:46·:47 의 `toBe(92)` 세 곳을 `toBe(93)` 으로(옛 모듈 항목이 하나 늘어난다 — 이 세 값 말고 다른 단언은 바꾸지 않는다).
- `it('maps all 76 old ...` 블록이 끝나는 `})` 바로 뒤에 아래 it 을 더한다(파일 :8 dummyT·:9 allModulesEnabled 를 그대로 쓴다).
```ts
  it('내 연차는 인사 > 근태·휴가 묶음에 결재 모듈 출처로 들어간다(사원도 보이게)', () => {
    const categories = getErpCategories(dummyT, allModulesEnabled)
    const hr = categories.find(c => c.key === 'cat-hr')!
    const group = hr.groups.find(g => g.key === 'attendance')!
    const item = group.items.find(i => i.href === '/hr/my-leave')!
    expect(item.sources).toEqual([{ module: 'approval', itemKey: 'my-leave' }])
    expect(group.items.map(i => i.key)).toEqual(['dashboard', 'attendance', 'leave', 'my-leave', 'compliance'])
  })
```

### §2 src/app/[lang]/hr/HrLayoutGate.tsx
- :10·:11 두 정규식의 `(?:contracts|mbo|wbs-timesheet)` 를 `(?:contracts|mbo|wbs-timesheet|my-leave)` 로. 그 밖 줄은 그대로.

### §3 메뉴
- src/data/erpModules/business.ts:133 enterprise 항목 줄 끝에 쉼표를 붙이고 그 다음 줄에 `            { key: "my-leave", href: "/hr/my-leave", label: t('내 연차') }` 를 더한다(approval 모듈 appr-group-1 의 셋째 항목).
- src/data/erpModules/categories.ts:104 를 `      ['hr', 'dashboard'], ['hr', 'attendance'], ['hr', 'leave'], ['approval', 'my-leave'], ['hr', 'compliance']` 로.
- src/components/topnav/topNavBreadcrumb.ts:103 ('/hr/contracts' 줄) 바로 위에 `    if (path.includes('/hr/my-leave')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('내 연차', '내 연차')];` 한 줄.

### §4 src/app/[lang]/hr/my-leave/page.tsx 새로
```tsx
import MyLeaveClient from '@/components/hr/leave/MyLeaveClient';

export default function HrMyLeavePage() {
  return <MyLeaveClient />;
}
```

### §5 src/components/hr/leave/MyLeaveClient.tsx 새로 ('use client', `export default function MyLeaveClient()`)
- 상태: `tab: 'balance' | 'requests'`(기본 'balance'), `asOf: string`(기본 ''), `formOpen: boolean`, `reloadKey: number`.
- `const balance = useLeaveBalance({ asOf: asOf || undefined });` 를 **탭과 상관없이 맨 위에서 한 번** 부른다(내 신청 탭도 policies 이름에 쓴다).
- 머리: `<h1>{t('내 연차')}</h1>`. 그 아래 `<div role="tablist">` 안 버튼 두 개 `role="tab"` `aria-selected` — '내 연차'(balance), '내 신청'(requests). 버튼 높이 `min-h-[44px]`.
- 패널은 `<div role="tabpanel">` 하나(지금 탭 내용만).
  - balance 탭: `<label>{t('기준일')}<input type="date" /></label>` 처럼 input 을 label 안에 넣는다(getByLabelText 가 찾도록. `value={asOf || balance.data?.today || ''}`, onChange 는 값이 `/^\d{4}-\d{2}-\d{2}$/` 에 맞을 때만 setAsOf). 그다음 loading 이면 `<p>{t('불러오는 중')}</p>`, errorCode 면 `<div role="alert">{leaveErrorText(t, balance.errorCode)}</div>` + `<button>{t('다시 시도')}</button>`(onClick balance.refetch), data 면 `<LeaveBalanceCards view={balance.data} />`.
  - requests 탭: `<MyLeaveRequests reloadKey={reloadKey} policies={balance.data?.policies ?? []} onChanged={() => void balance.refetch()} onRequest={() => setFormOpen(true)} />`.
- 패널 **밖**(머리 쪽, tabpanel 바깥)에 '휴가 신청' 버튼 하나: 감싸는 div `fixed bottom-0 inset-x-0 p-4 sm:static sm:p-0`(창이 아니므로 `inset-0` 금지). 페이지 바깥 div 에 `pb-24 sm:pb-0`.
- `<HrLeaveFormModal isOpen={formOpen} onClose={() => setFormOpen(false)} onSubmit={() => { void balance.refetch(); setReloadKey(k => k + 1); }} />` — mode 속성은 넘기지 않는다(레인 R 이 지운다).
- 화면 문구는 모두 `t('글자 그대로')`(SPEC §5, 이미 ko.json 에 있다).

### §6 src/components/hr/leave/MyLeaveRequests.tsx 새로 ('use client', named export `MyLeaveRequests`)
- props `{ reloadKey: number; policies: LeavePolicyOption[]; onChanged: () => void; onRequest: () => void }`.
- 행 타입 `{ id: string; document_no: string; leave_policy_id: string; starts_on: string; ends_on: string; units: string; status: string; cancelled: boolean; display_status: string }`.
- `const scope = useHrScope();` `const load = useCallback((signal: AbortSignal) => v2Fetch<{ rows: Row[] }>('/api/v2/hr/me/leave-requests', { companyId: scope.context.companyId, branchId: scope.context.branchId, signal }), [scope.context.companyId, scope.context.branchId, reloadKey]);` `const query = useV2Query(load, scope.context.enabled);`
- loading → `<p>{t('불러오는 중')}</p>`. query.error → alert leaveErrorText(t, V2Error 면 code, 아니면 null) + '다시 시도'.
- 0행 → `<p>{t('신청 내역이 없습니다.')}</p>` + `<button>{t('휴가 신청')}</button>`(onClick onRequest).
- 행마다 `<li>` 하나(표와 카드를 두 번 그리지 않는다 — 한 마크업을 `grid gap-1 sm:grid-cols-6` 로). 칸은 각각 따로 `<span>`: document_no · 종류 이름(policies 에서 id 로 찾은 name, 없으면 t('지난 휴가 종류')) · `${starts_on} ~ ${ends_on}` · formatDaysAndHours(Number(units)) · leaveStatusLabel(t, display_status).
  - display_status === 'SUBMITTED' 면 `<button>{t('철회')}</button>`(min-h-[44px]).
  - display_status === 'APPROVED' 면 `<span>{t('승인된 휴가 취소는 인사 담당에게 요청하세요.')}</span>`.
- 철회: `const confirm = useConfirm();` `if (!(await confirm({ message: t('이 신청을 철회할까요? 철회하면 다시 신청해야 합니다.'), danger: true }))) return;` → 진행 중 버튼 disabled → `await v2Mutate(\`/api/v2/hr/me/leave-requests/${encodeURIComponent(row.id)}/cancel\`, { method: 'POST', body: '{}', companyId, branchId })` → `toast.success(t('철회했습니다.'))` → `void query.refetch(); onChanged();`. 실패하면 목록 위 `<div role="alert">{leaveErrorText(t, code)}</div>`(V2Error 면 code, 아니면 null) 후 `void query.refetch();`. 다음 철회를 누르면 alert 를 지운다.
- 파일 199줄 이하.

### §7 확인·보고·커밋
- verify 명령을 포그라운드로 끝까지 돌려 exit 0. 실패하면 고치고 다시. §1 시험 단언은 바꾸지 않는다.
- REPORT_PGR167-E.md: §1 실패 확인 it 이름, 각 § 결과, verify 마지막 20줄.

## 허용
- 새 파일 src/app/[lang]/hr/my-leave/page.tsx·src/components/hr/leave/MyLeaveClient.tsx·src/components/hr/leave/MyLeaveRequests.tsx·두 시험 파일 만들기.
- categories.test.ts:33·46·47 의 92 → 93(항목 하나 추가 때문), 새 it 하나 추가.
- 커밋:
git commit -m "feat(hr): PGR167-E 본인 연차 화면 /hr/my-leave — 잔여 카드·기준일·내 신청·철회, 인사 문 본인용 예외, 메뉴 내 연차(결재 모듈 출처)"

## 금지
- owns 밖 파일 수정 금지. 특히 src/components/hr/HrLeaveFormModal.tsx(레인 R)·src/locales/*.json(문구는 레인 F 가 이미 넣음 — ko.json 에 없는 문구를 써야 할 때는 고치지 말고 REPORT 에 적고 멈춘다)·src/components/hr/leave/LeaveBalanceCards.tsx·src/hooks/hr/useLeaveBalance.ts.
- HrLayoutGate.tsx:18 RoleGuard 를 지우거나 정규식을 `my-leave` 밖으로 넓히는 것 금지(`/hr/my-leave-admin` 은 문을 거쳐야 한다).
- categories.test.ts 의 92→93 세 곳 밖 단언 변경·삭제 금지. §1 시험 단언·기대값 변경·삭제·skip·timeout 변경 금지.
- `t(변수)` 금지, 서버 message 를 화면에 보이기 금지, 화면에서 fetch 직접 호출 금지(src/lib/v2/client.ts:48 v2Fetch·:134 v2Mutate), `new Date().toISOString()` 으로 오늘 만들기 금지(응답 today 를 쓴다).
- 표와 카드를 같은 데이터로 두 번 렌더 금지(시험이 한 번만 찾는다).
