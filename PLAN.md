---
intent: "PGR167-A: 인사 휴가 탭(HrLeaveTab)을 관리자 '신청 처리' 화면으로 다시 쓴다 — 보조 탭(신청 처리·직원별 연차·연차 설정), 월 겹침 거름, 직원·종류 이름·일시간·관리자 상태 라벨, 승인·반려·옛 초안 제출, 승인 취소 창(사유 1~500자 → 범용 cancel), code 별 오류 문구. 설계 docs/design/pg-leave-h/SPEC.md §3 M4·§4, FLOW §3 M4, WIREFRAME M4"
design: docs/design/pg-leave-h/SPEC.md
risk: medium
bundle: "설계 SPEC §7 레인표대로 화면 컴포넌트별로 나눈 병렬 레인 — 묶으면 다른 레인과 owns 가 겹친다"
base: "afd6d7d7"
owns:
  - src/components/hr/HrLeaveTab.tsx
  - src/components/hr/leave/LeaveCancelApprovedModal.tsx
  - src/components/hr/__tests__/hrLeaveProcess.ui.test.tsx
  - REPORT_PGR167-A.md
owns_source: "클로드 확인(11-21, 기준 PGR167-F 병합 위). src/components/hr/HrLeaveTab.tsx(50줄): :12-17 props(바꾸지 않는다 — src/app/[lang]/hr/components/HrLeaveFrame.tsx:18-31 이 그대로 넘김), :20-22 useHrRows leave-requests·employees + useV2Mutation, :25-34 transition = mutation.mutate({from,to},{id,action:'transition'}), :37 LeavePolicyPanel·LeaveSummaryCards 를 맨 위에 그림, :40 오류 한 줄, :41 starts_on.startsWith(달) 거름, :43 units+'단위'·원 status, :44-46 버튼, :48 HrLeaveFormModal. 기존 시험 src/components/hr/__tests__/hrLeave.ui.test.tsx:33-43(레인 R 소유, 이 레인은 안 고침) 이 HrLeaveTab 을 hrTestSupport network() 로 렌더해 DRAFT '제출'·SUBMITTED '승인'/'반려' 버튼을 찾고 /api/v2/r/leave-requests/{id}/transition 본문 {from,to} 를 단언 — 그대로 통과해야 한다. network() (src/components/hr/__tests__/hrTestSupport.ts:19-59) 는 /api/v2/me·/api/v2/r/‹자원→(/id)(/transition/cancel) 만 받고, fail{resource,writesOnly,status} 면 {error:{code:'FORBIDDEN'}} 을 돌려준다. 고정 자료 src/components/hr/__tests__/hrFixtures.ts:14-15 employees 홍직원, :39-40 leave-policies 기본 연차(id projectId), :41-42 leave-requests LR-1 2026-11-08 units '1.0000' DRAFT. useAuth 목은 appUser{uid,company_code} 라 canManageHr false. 범용 cancel src/app/api/v2/r/[resource]/[id]/cancel 본문 {reason} 1~500. useV2Mutation src/hooks/v2/useV2Mutation.ts:6-12 action 'transition'/'cancel', headers 받음, 실패하면 오류를 던진다. 권한 src/utils/permissions/clientPermissions.ts:187 canManageHr(appUser). 정책 스키마 src/hooks/hr/hrSchemas.ts policySchema. 공통(F) src/lib/hr/leaveDisplay.ts adminLeaveStatusLabel·src/lib/hr/leaveErrorText.ts·src/hooks/hr/useLeaveBalance.ts formatDaysAndHours. 오류 code src/lib/v2/errors.ts V2Error.code. 모달 src/components/common/ModalPortal.tsx."
tests_checked:
  - "src/components/hr/__tests__/hrLeave.ui.test.tsx:33-43 — 전이 시험, 바꾸지 않고 통과"
verify: npx vitest run -c vitest.ui.config.mts src/components/hr/__tests__/hrLeaveProcess.ui.test.tsx src/components/hr/__tests__/hrLeave.ui.test.tsx && npx tsc --noEmit -p tsconfig.json && npm run check-i18n && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 2
prior_failure:
  - 계약 §1 시험의 글자 수 기대값이 틀렸다('  중복 신청  '.trim() 은 5글자인데 '8/500' 을 기대) — 클로드가 '5/500' 으로 바로잡았다. 시험 파일의 그 한 줄만 계약대로 고치고 나머지 구현은 이미 작업 트리에 있다
open:
  - none
---

# PGR167-A — 관리자 신청 처리

## 할 일

### §0 재시도(attempt 2) — 작업 트리에 지난 시도의 구현(HrLeaveTab.tsx·LeaveCancelApprovedModal.tsx·hrLeaveProcess.ui.test.tsx·REPORT)이 커밋되지 않은 채 있다. 지우지 말고 이어서 한다: hrLeaveProcess.ui.test.tsx 의 `8/500` 단언 한 줄을 아래 §1 대로 `5/500` 으로 바꾼 뒤 verify 를 처음부터 끝까지 돌리고, exit 0 이면 REPORT 를 갱신하고 허용 절의 커밋을 한다.

### §1 실패하는 시험 먼저 — src/components/hr/__tests__/hrLeaveProcess.ui.test.tsx 를 그대로 만든다
만든 뒤 §2 전에 `npx vitest run -c vitest.ui.config.mts src/components/hr/__tests__/hrLeaveProcess.ui.test.tsx` 로 실패를 확인하고 REPORT 에 실패한 it 이름을 적는다.
```tsx
import './hrTestSupport';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { network } from './hrTestSupport';
import { id } from './hrFixtures';

const ui = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() }, manage: false }));
vi.mock('sonner', () => ({ toast: ui.toast }));
vi.mock('@/utils/permissions/clientPermissions', async (original) => ({
  ...(await original<typeof import('@/utils/permissions/clientPermissions')>()), canManageHr: () => ui.manage,
}));
vi.mock('../LeaveSummaryCards', () => ({ default: () => <p>직원별 목</p> }));
vi.mock('../LeavePolicyPanel', () => ({ LeavePolicyPanel: () => <p>설정 목</p> }));

import { HrLeaveTab } from '../HrLeaveTab';

afterEach(() => { cleanup(); vi.clearAllMocks(); ui.manage = false; });
const props = {
  leaves: [], leaveMonth: '2026-11', setLeaveMonth: () => undefined, branchFilter: '',
  setBranchFilter: () => undefined, uniqueBranches: [], visibleBranches: [],
  effectiveBranchFilter: null, expandedBranches: {}, toggleBranch: () => undefined, isDirectorOrAbove: true,
};
const gets = (api: ReturnType<typeof network>, path: string) =>
  api.fetcher.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === 'GET' && String(url).startsWith(path)).length;

it('행은 직원·종류 이름·기간·일시간·관리자 상태 라벨을 보이고 원 값은 보이지 않는다', async () => {
  const api = network();
  api.rows['leave-requests'][0].status = 'SUBMITTED';
  render(<HrLeaveTab {...props} />);
  const row = (await screen.findByText('홍직원')).closest('li') as HTMLElement;
  for (const text of ['기본 연차', '2026-11-08 ~ 2026-11-08', '1시간', '제출']) expect(within(row).getByText(text)).toBeTruthy();
  expect(within(row).queryByText(/SUBMITTED|단위/)).toBeNull();
});

it('월 거름은 그 달에 걸친 휴가를 보이고 다른 달만 걸친 휴가는 뺀다', async () => {
  const api = network();
  const base = api.rows['leave-requests'][0];
  api.rows['leave-requests'] = [
    { ...base, id: '99999999-9999-4999-8999-999999999991', document_no: 'LR-A', starts_on: '2026-10-30', ends_on: '2026-11-02', status: 'SUBMITTED' },
    { ...base, id: '99999999-9999-4999-8999-999999999992', document_no: 'LR-B', starts_on: '2026-12-01', ends_on: '2026-12-01', status: 'SUBMITTED' },
  ];
  render(<HrLeaveTab {...props} />);
  expect(await screen.findByText('2026-10-30 ~ 2026-11-02')).toBeTruthy();
  expect(screen.queryByText('2026-12-01 ~ 2026-12-01')).toBeNull();
});

it('이 달 신청이 없으면 빈 안내', async () => {
  const api = network();
  api.rows['leave-requests'][0].starts_on = '2026-09-01';
  api.rows['leave-requests'][0].ends_on = '2026-09-01';
  render(<HrLeaveTab {...props} />);
  expect(await screen.findByText('이 달의 휴가 신청이 없습니다.')).toBeTruthy();
});

it('승인 성공은 토스트, 승인 권한 없음(isDirectorOrAbove false)이면 승인·반려·승인 취소 버튼이 없다', async () => {
  const api = network();
  api.rows['leave-requests'][0].status = 'SUBMITTED';
  const { unmount } = render(<HrLeaveTab {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: '승인' }));
  await waitFor(() => expect(ui.toast.success).toHaveBeenCalledWith('승인했습니다.'));
  unmount();
  network().rows['leave-requests'][0].status = 'SUBMITTED';
  render(<HrLeaveTab {...props} isDirectorOrAbove={false} />);
  await screen.findByText('홍직원');
  expect(screen.queryByRole('button', { name: '승인' })).toBeNull();
  expect(screen.queryByRole('button', { name: '반려' })).toBeNull();
});

it('전이 실패는 목록 위 한 곳에 직원 이름과 code 문구를 보이고 목록을 다시 읽는다', async () => {
  const api = network();
  api.rows['leave-requests'][0].status = 'SUBMITTED';
  api.fail.resource = 'leave-requests'; api.fail.writesOnly = true; api.fail.status = 403;
  render(<HrLeaveTab {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: '승인' }));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toBe('홍직원: 권한이 없습니다.');
  await waitFor(() => expect(gets(api, '/api/v2/r/leave-requests')).toBeGreaterThanOrEqual(2));
  expect(ui.toast.success).not.toHaveBeenCalled();
});

it('승인 행의 승인 취소는 사유 창을 열고 사유를 범용 cancel 에 한 번 보낸다', async () => {
  const api = network();
  api.rows['leave-requests'][0].status = 'APPROVED';
  render(<HrLeaveTab {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: '승인 취소' }));
  const dialog = await screen.findByRole('dialog', { name: '승인 취소' });
  expect(within(dialog).getByText('취소하면 이 신청은 목록에서 빠집니다. 법정 연차는 사용분이 되돌아갑니다.')).toBeTruthy();
  const send = within(dialog).getByRole('button', { name: '승인 취소' }) as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText('승인 취소 사유'), { target: { value: '  중복 신청  ' } });
  expect(within(dialog).getByText('5/500')).toBeTruthy();
  fireEvent.click(send);
  await waitFor(() => expect(api.writes()).toHaveLength(1));
  api.expectWrite('/api/v2/r/leave-requests/' + id + '/cancel', { reason: '중복 신청' });
  await waitFor(() => expect(ui.toast.success).toHaveBeenCalledWith('승인을 취소했습니다.'));
  expect(screen.queryByRole('dialog', { name: '승인 취소' })).toBeNull();
});

it('승인 취소 실패는 창 안 문구로 보이고 창은 남는다', async () => {
  const api = network();
  api.rows['leave-requests'][0].status = 'APPROVED';
  api.fail.resource = 'leave-requests'; api.fail.writesOnly = true; api.fail.status = 403;
  render(<HrLeaveTab {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: '승인 취소' }));
  const dialog = await screen.findByRole('dialog', { name: '승인 취소' });
  fireEvent.change(within(dialog).getByLabelText('승인 취소 사유'), { target: { value: '중복' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '승인 취소' }));
  expect((await within(dialog).findByRole('alert')).textContent).toBe('권한이 없습니다.');
  expect(screen.getByRole('dialog', { name: '승인 취소' })).toBeTruthy();
});

it('보조 탭: 기본은 신청 처리, 직원별 연차로 바꾸면 직원별 화면, 연차 설정은 canManageHr 일 때만', async () => {
  network();
  const { unmount } = render(<HrLeaveTab {...props} />);
  expect(screen.getByRole('tab', { name: '신청 처리' }).getAttribute('aria-selected')).toBe('true');
  expect(screen.queryByRole('tab', { name: '연차 설정' })).toBeNull();
  expect(screen.queryByText('직원별 목')).toBeNull();
  fireEvent.click(screen.getByRole('tab', { name: '직원별 연차' }));
  expect(screen.getByText('직원별 목')).toBeTruthy();
  unmount();
  ui.manage = true;
  network();
  render(<HrLeaveTab {...props} />);
  fireEvent.click(screen.getByRole('tab', { name: '연차 설정' }));
  expect(screen.getByText('설정 목')).toBeTruthy();
});
```

### §2 src/components/hr/HrLeaveTab.tsx 다시 쓰기
- :12-17 `HrLeaveTabProps` 와 named export `HrLeaveTab` 은 그대로(HrLeaveFrame.tsx:18-31 호출부 불변).
- 보조 탭 상태 `sub: 'process' | 'staff' | 'settings'`(기본 'process'). `<div role="tablist">` 안 `role="tab"` 버튼 `aria-selected`: t('신청 처리') · t('직원별 연차') · `canManageHr(appUser)` 일 때만 t('연차 설정'). `appUser` 는 `useAuth()` 에서(`@/contexts/AuthContext`). 버튼 `min-h-[44px]`.
- 'staff' → `<LeaveSummaryCards />`, 'settings' → `<LeavePolicyPanel />` 만(지금 :37 처럼 맨 위에 늘 그리지 않는다 — 기본 탭에서 /api/v2/hr/* 를 부르지 않게).
- 'process':
  - `useHrRows('leave-requests', leaveSchema)`(셋째 인자 없음 — 200건씩 끝까지 읽는다), `useHrRows('employees', employeeSchema)`, `useHrRows('leave-policies', policySchema)`.
  - `<label>{t('조회 연월')}<input type="month" .../></label>` 지금 :39 그대로. '휴가 신청' 버튼과 `HrLeaveFormModal`(:38·:48)도 그대로 두되 `mode` 속성은 넘기지 않는다.
  - 거름: `const first = \`${props.leaveMonth}-01\`; const last = \`${props.leaveMonth}-31\`;` → `item.starts_on <= last && item.ends_on >= first`(문자열 비교).
  - 0건 → `<p>{t('이 달의 휴가 신청이 없습니다.')}</p>`.
  - 행 `<li>` 하나에 칸마다 따로 `<span>`: 직원 이름(없으면 t('직원 정보 없음')) · 종류 이름(policies 에서 leave_policy_id 로, 없으면 t('지난 휴가 종류')) · `${starts_on} ~ ${ends_on}` · `formatDaysAndHours(Number(item.units))` · `adminLeaveStatusLabel(t, item.status)`. 지금 :43 의 원 status·`t('단위')` 는 없앤다. 375 는 세로, `sm:` 가로(`grid sm:grid-cols-6`).
  - 버튼: DRAFT → t('제출')(to SUBMITTED). SUBMITTED && props.isDirectorOrAbove → t('승인')(APPROVED)·t('반려')(REJECTED). APPROVED && props.isDirectorOrAbove → t('승인 취소')(창 열기). 버튼 `min-h-[44px]`, 진행 중 disabled.
  - transition: 지금 :30 `mutation.mutate({ from: item.status, to }, { id, action: 'transition' })` 그대로. 성공 → APPROVED 면 `toast.success(t('승인했습니다.'))`, REJECTED 면 `toast.success(t('반려했습니다.'))`(SUBMITTED 는 토스트 없음). 실패 → `setError(\`${이름}: ${leaveErrorText(t, code)}\`)`(code = `error instanceof V2Error ? error.code : null`). 성공·실패 모두 끝에 `await query.refetch(); await props.onRefresh?.();`. 다음 처리를 누르면 error 를 지운다.
  - 오류 표시: 목록 **위** 한 곳 `<p role="alert">{error}</p>`(행 아래 아님). 목록 읽기 실패(query.error·employees.error)는 같은 자리에 leaveErrorText(t, code).
- 승인 취소: `cancelTarget: { id: string; name: string } | null` 상태 → `<LeaveCancelApprovedModal target={cancelTarget} onClose={() => setCancelTarget(null)} onDone={async () => { setCancelTarget(null); toast.success(t('승인을 취소했습니다.')); await query.refetch(); await props.onRefresh?.(); }} />`.
- 파일 199줄 이하.

### §3 src/components/hr/leave/LeaveCancelApprovedModal.tsx 새로 ('use client', named export)
- props `{ target: { id: string; name: string } | null; onClose: () => void; onDone: () => void | Promise<void> }`. target 이 null 이면 null 렌더.
- 열릴 때(target.id 가 바뀔 때) `key = crypto.randomUUID()` 하나, reason '' , error null 로 초기화.
- `const scope = useHrScope(); const mutation = useV2Mutation('leave-requests', scope.context);`
- `<ModalPortal>` 안 `<div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40">` → `<div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-h-dvh overflow-y-auto bg-white p-4 sm:max-w-md sm:rounded">`.
  - `<h2 id={titleId}>{t('승인 취소')}</h2>`(titleId = useId()), 그 아래 `<p>{target.name}</p>`.
  - `<p>{t('취소하면 이 신청은 목록에서 빠집니다. 법정 연차는 사용분이 되돌아갑니다.')}</p>`.
  - error 면 `<p role="alert">{error}</p>`.
  - `<label htmlFor={reasonId}>{t('승인 취소 사유')}</label><textarea id={reasonId} maxLength={500} autoFocus value={reason} .../>` + `<span>{reason.trim().length}/500</span>`.
  - 버튼 줄 `sticky bottom-0`: `<button disabled={reason.trim().length === 0 || mutation.loading}>{t('승인 취소')}</button>` · `<button onClick={onClose}>{t('닫기')}</button>`. Esc 키(keydown 'Escape')로 onClose.
- 보내기: `await mutation.mutate({ reason: reason.trim() }, { id: target.id, action: 'cancel', headers: { 'Idempotency-Key': key }, retries: 1 })` → 성공 `await onDone()`. 실패 → `setError(leaveErrorText(t, error instanceof V2Error ? error.code : null))`, 창 유지, 같은 key 로 다시 보낼 수 있다.
- 파일 199줄 이하.

### §4 확인·보고·커밋
- verify 를 포그라운드로 끝까지 돌려 exit 0. 실패하면 고치고 다시. §1 단언과 hrLeave.ui.test.tsx 는 바꾸지 않는다.
- REPORT_PGR167-A.md: §1 실패 확인 it 이름, 각 § 결과, verify 마지막 20줄.

## 허용
- HrLeaveTab.tsx 를 통째로 다시 쓰기(props·export 이름 유지), 새 파일 LeaveCancelApprovedModal.tsx·hrLeaveProcess.ui.test.tsx 만들기.
- 커밋:
git commit -m "feat(hr): PGR167-A 관리자 신청 처리 — 보조 탭, 월 겹침 거름, 이름·일시간·상태 라벨, 승인·반려·승인 취소 창, code 별 오류 문구"

## 금지
- owns 밖 파일 수정 금지. 특히 src/components/hr/__tests__/hrLeave.ui.test.tsx(레인 R)·src/components/hr/__tests__/hrTestSupport.ts:19-59(공용 목)·src/components/hr/HrLeaveFormModal.tsx(레인 R)·src/components/hr/LeaveSummaryCards.tsx(레인 B)·src/components/hr/LeavePolicyPanel.tsx(레인 S)·src/locales/*.json(문구는 레인 F 가 넣음 — ko.json 에 없는 문구를 써야 할 때는 REPORT 에 적고 멈춘다).
- HrLeaveTab.tsx:12-17 props 이름·타입 변경 금지. `useHrRows` 셋째 인자에 `limit` 넣기 금지(src/lib/v2/client.ts:128 INVALID_FILTER).
- §1 시험 단언·기대값 변경·삭제·skip·timeout 변경 금지. 서버 message 를 화면에 보이기 금지, `t(변수)` 금지.
- 기본 보조 탭에서 /api/v2/hr/* 호출 금지(hrTestSupport.ts:27 이 그 밖 경로를 throw).
