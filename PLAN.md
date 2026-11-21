---
intent: "PGR167-S: 연차 설정(LeavePolicyPanel)을 PG 설정 화면으로 만든다 — 계산 방식 라디오 3·출근 기준 라디오 2·시작일·잠김 띠, 바뀐 것이 있을 때만 저장, 켤 때 확인, PUT 응답으로 갱신, 403 이면 권한 문구만. 기존 휴가 정책 목록은 유지. 설계 docs/design/pg-leave-h/SPEC.md §3 M3, FLOW §3, WIREFRAME M3"
design: docs/design/pg-leave-h/SPEC.md
risk: medium
bundle: "설계 SPEC §7 레인표대로 화면 컴포넌트별로 나눈 병렬 레인 — 묶으면 다른 레인과 owns 가 겹친다"
base: "afd6d7d7"
owns:
  - src/components/hr/LeavePolicyPanel.tsx
  - src/components/hr/__tests__/leavePolicyPanel.ui.test.tsx
  - REPORT_PGR167-S.md
owns_source: "클로드 확인(11-21, 기준 afd6d7d7 = PGR167-F 병합 위). src/components/hr/LeavePolicyPanel.tsx(17줄): :8 named export LeavePolicyPanel(_props {onPolicyChanged?, onNavigateToStaff?}), :10 useHrRows('leave-policies', policySchema), :12-14 정책 목록(이름·code·기간), :15 HrPending '정책 변경'. 호출부 1곳 src/components/hr/HrLeaveTab.tsx:8·:37(레인 A 가 '연차 설정' 보조 탭에서 ‹LeavePolicyPanel /→ 로 부름, props 없음). 서버 src/app/api/v2/hr/leave-accrual/settings/route.ts GET(read·company_setting) → readLeaveSettingsView, PUT(manage·company_setting) 입력 src/server/hr/leave/saveSettings.ts:11-14 {mode OFF/HIRE_DATE/FISCAL_JAN1, attendance_basis PUNCH/EXCEPTION 선택} strict, 응답 같은 view. view 모양 src/server/hr/leave/settings.ts:28-35 {mode, attendance_basis, basis_history, policies{annual,monthly}, started_on/null, locked} + saveSettings.ts:16 route_actor_member_id. 잠김이면 PUT 은 409 LEAVE_MODE_LOCKED(saveSettings.ts:36-38). 오류 문구 src/lib/hr/leaveErrorText.ts leaveErrorText(t, code)(LEAVE_MODE_LOCKED·FORBIDDEN 포함), V2Error src/lib/v2/errors.ts. 읽기 src/lib/v2/client.ts:48 v2Fetch(path,{companyId,branchId,signal}), 쓰기 :134 v2Mutate(path,{method,body,companyId,branchId}) 가 Idempotency-Key 를 넣는다(:27-34). 쿼리 src/hooks/v2/useV2Query.ts useV2Query(load, enabled) {data,error,loading,refetch}. 범위 src/hooks/hr/useHrScope.ts context{companyId,branchId,enabled}. 확인 src/components/common/confirm/useConfirm.ts:13 useConfirm() → (options:{message,danger?}) → Promise‹boolean→. 시험 목 src/components/hr/__tests__/hrTestSupport.ts:19-59 network()(/api/v2/me·/api/v2/r/* 만, 공용 — 안 고침), 고정 자료 src/components/hr/__tests__/hrFixtures.ts:39-40 leave-policies 기본 연차."
tests_checked:
  - "src/components/hr/__tests__/hrLeave.ui.test.tsx:33-43 — HrLeaveTab 전이 시험, 이 레인 변경과 무관하게 통과"
verify: npx vitest run -c vitest.ui.config.mts src/components/hr/__tests__/leavePolicyPanel.ui.test.tsx src/components/hr/__tests__/hrLeave.ui.test.tsx && npx tsc --noEmit -p tsconfig.json && npm run check-i18n && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR167-S — 연차 설정

## 할 일

### §1 실패하는 시험 먼저 — src/components/hr/__tests__/leavePolicyPanel.ui.test.tsx 를 그대로 만든다
만든 뒤 §2 전에 `npx vitest run -c vitest.ui.config.mts src/components/hr/__tests__/leavePolicyPanel.ui.test.tsx` 로 실패를 확인하고 REPORT 에 실패한 it 이름을 적는다.
```tsx
import './hrTestSupport';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';

const ui = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() }, confirm: vi.fn(async () => true) }));
vi.mock('sonner', () => ({ toast: ui.toast }));
vi.mock('@/components/common/confirm/useConfirm', () => ({ useConfirm: () => ui.confirm, default: () => ui.confirm }));

import { LeavePolicyPanel } from '../LeavePolicyPanel';

afterEach(() => { cleanup(); vi.clearAllMocks(); ui.confirm.mockImplementation(async () => true); });

const settings = (over: Record<string, unknown> = {}) => ({ mode: 'OFF', attendance_basis: 'EXCEPTION', basis_history: [],
  policies: { annual: null, monthly: null }, started_on: null, locked: false, route_actor_member_id: null, ...over });

function api(opts: { get?: Record<string, unknown>; getStatus?: number; put?: Record<string, unknown>; putStatus?: number; code?: string } = {}) {
  const net = network();
  const get = vi.fn(async () => (opts.getStatus ?? 200) < 400 ? Response.json(settings(opts.get))
    : Response.json({ error: { code: 'FORBIDDEN' } }, { status: opts.getStatus }));
  const put = vi.fn(async (_init?: RequestInit) => (opts.putStatus ?? 200) < 400 ? Response.json(settings(opts.put))
    : Response.json({ error: { code: opts.code ?? 'LEAVE_MODE_LOCKED' } }, { status: opts.putStatus }));
  vi.stubGlobal('fetch', vi.fn(async (path: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(path), 'https://example.test');
    if (url.pathname === '/api/v2/hr/leave-accrual/settings') return (init?.method ?? 'GET') === 'PUT' ? put(init) : get();
    return net.fetcher(path, init);
  }));
  return { get, put };
}
const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement;
const save = () => screen.getByRole('button', { name: '저장' }) as HTMLButtonElement;

it('설정을 읽어 방식·출근 기준 라디오, 시작일, 고지를 보이고 바뀐 것이 없으면 저장 비활성', async () => {
  api();
  render(<LeavePolicyPanel />);
  expect(await screen.findByRole('group', { name: '연차 계산 방식' })).toBeTruthy();
  expect(screen.getByRole('group', { name: '출근 기준' })).toBeTruthy();
  expect(radio('끔').checked).toBe(true);
  expect(radio('예외 기록 기준').checked).toBe(true);
  expect(screen.getByText('아직 켜지 않음')).toBeTruthy();
  expect(screen.getByText('연차는 법정 기준만큼 자동으로 생깁니다. 더 주는 것은 조정으로 합니다.')).toBeTruthy();
  expect(screen.getByText('저장하면 연차 자동 계산 실행 계정이 지금 로그인한 계정으로 바뀝니다.')).toBeTruthy();
  expect(save().disabled).toBe(true);
  expect(await screen.findByText(/기본 연차/)).toBeTruthy();
});

it('켜면 확인을 묻고, 확인하면 PUT {mode, attendance_basis} 한 번 → 응답으로 갱신·토스트', async () => {
  const { put } = api({ put: { mode: 'HIRE_DATE', started_on: '2026-11-21' } });
  render(<LeavePolicyPanel />);
  await screen.findByRole('group', { name: '연차 계산 방식' });
  fireEvent.click(radio('입사일 기준'));
  expect(save().disabled).toBe(false);
  fireEvent.click(save());
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
  expect(ui.confirm).toHaveBeenCalledWith(expect.objectContaining({
    message: '켜면 오늘부터 연차가 법정 기준대로 생깁니다. 첫 연차가 기록되면 방식을 바꿀 수 없습니다. 진행할까요?' }));
  const init = put.mock.calls[0][0];
  expect(JSON.parse(String(init?.body))).toEqual({ mode: 'HIRE_DATE', attendance_basis: 'EXCEPTION' });
  expect(new Headers(init?.headers).get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
  await waitFor(() => expect(ui.toast.success).toHaveBeenCalledWith('저장했습니다.'));
  expect(screen.getByText('2026-11-21')).toBeTruthy();
  expect(save().disabled).toBe(true);
});

it('확인을 거절하면 보내지 않는다', async () => {
  ui.confirm.mockImplementation(async () => false);
  const { put } = api();
  render(<LeavePolicyPanel />);
  await screen.findByRole('group', { name: '연차 계산 방식' });
  fireEvent.click(radio('1월 1일 기준'));
  fireEvent.click(save());
  await waitFor(() => expect(ui.confirm).toHaveBeenCalledTimes(1));
  expect(put).not.toHaveBeenCalled();
});

it('출근 기준만 바꾸면 확인 없이 저장한다', async () => {
  const { put } = api({ get: { mode: 'HIRE_DATE', started_on: '2026-01-01' }, put: { mode: 'HIRE_DATE', attendance_basis: 'PUNCH', started_on: '2026-01-01' } });
  render(<LeavePolicyPanel />);
  await screen.findByRole('group', { name: '연차 계산 방식' });
  fireEvent.click(radio('출퇴근 기록 기준'));
  fireEvent.click(save());
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
  expect(ui.confirm).not.toHaveBeenCalled();
  expect(JSON.parse(String(put.mock.calls[0][0]?.body))).toEqual({ mode: 'HIRE_DATE', attendance_basis: 'PUNCH' });
});

it('잠겨 있으면 방식 라디오 비활성과 띠, 출근 기준은 바꿀 수 있다', async () => {
  api({ get: { mode: 'HIRE_DATE', started_on: '2026-01-01', locked: true } });
  render(<LeavePolicyPanel />);
  expect(await screen.findByText('연차 원장 기록이 있어 방식을 바꿀 수 없습니다. 출근 기준은 바꿀 수 있습니다.')).toBeTruthy();
  for (const name of ['끔', '입사일 기준', '1월 1일 기준']) expect(radio(name).disabled).toBe(true);
  expect(radio('출퇴근 기록 기준').disabled).toBe(false);
});

it('저장이 거부되면 code 문구를 보이고 토스트는 없다', async () => {
  api({ putStatus: 409, code: 'LEAVE_MODE_LOCKED' });
  render(<LeavePolicyPanel />);
  await screen.findByRole('group', { name: '연차 계산 방식' });
  fireEvent.click(radio('입사일 기준'));
  fireEvent.click(save());
  expect((await screen.findByRole('alert')).textContent).toBe('연차 원장 기록이 있어 방식을 바꿀 수 없습니다. 출근 기준은 바꿀 수 있습니다.');
  expect(ui.toast.success).not.toHaveBeenCalled();
});

it('설정 읽기가 403 이면 권한 문구만 보이고 라디오는 숨기며 정책 목록은 유지', async () => {
  api({ getStatus: 403 });
  render(<LeavePolicyPanel />);
  expect((await screen.findByRole('alert')).textContent).toBe('권한이 없습니다.');
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
  expect(await screen.findByText(/기본 연차/)).toBeTruthy();
});
```

### §2 src/components/hr/LeavePolicyPanel.tsx 다시 쓰기 (named export·props 타입 :8 그대로)
- 설정 읽기: `const scope = useHrScope(); const load = useCallback((signal: AbortSignal) => v2Fetch<Settings>('/api/v2/hr/leave-accrual/settings', { companyId: scope.context.companyId, branchId: scope.context.branchId, signal }), [scope.context.companyId, scope.context.branchId]); const settings = useV2Query(load, scope.context.enabled);`
  - `Settings` 타입은 이 파일 안에 `{ mode: 'OFF' | 'HIRE_DATE' | 'FISCAL_JAN1'; attendance_basis: 'PUNCH' | 'EXCEPTION'; started_on: string | null; locked: boolean }`(쓰는 필드만).
- 표시 값: `saved`(마지막 서버 값) 상태 = settings.data, PUT 응답이 오면 그 응답으로 바꾼다. `draft` 상태 `{ mode, attendance_basis }` 는 saved 가 바뀔 때마다 saved 로 다시 맞춘다.
- 읽기 실패: `<p role="alert">{leaveErrorText(t, code)}</p>`(code = V2Error 면 .code, 아니면 null)만 보이고 라디오·저장 버튼은 그리지 않는다. 아래 정책 목록은 그대로 둔다.
- 마크업(설정을 읽었을 때):
  - `<fieldset><legend>{t('연차 계산 방식')}</legend>` 라디오 3: OFF t('끔') · HIRE_DATE t('입사일 기준') · FISCAL_JAN1 t('1월 1일 기준'). `<label><input type="radio" name={modeName} disabled={saved.locked} .../>{글자}</label>`, 줄 높이 `min-h-[44px]`.
  - saved.locked 면 fieldset 위에 `<p role="status">{t('연차 원장 기록이 있어 방식을 바꿀 수 없습니다. 출근 기준은 바꿀 수 있습니다.')}</p>`.
  - `<fieldset><legend>{t('출근 기준')}</legend>` 라디오 2: EXCEPTION t('예외 기록 기준') · PUNCH t('출퇴근 기록 기준')(잠김과 무관하게 활성).
  - `<p>{t('연차 계산 시작일')} <span>{saved.started_on ?? t('아직 켜지 않음')}</span></p>` — started_on 이 있으면 span 글자는 날짜 문자열만.
  - 고지 두 줄: `<p>{t('연차는 법정 기준만큼 자동으로 생깁니다. 더 주는 것은 조정으로 합니다.')}</p>` · `<p>{t('저장하면 연차 자동 계산 실행 계정이 지금 로그인한 계정으로 바뀝니다.')}</p>`.
  - 저장 오류 `{saveError && <p role="alert">{saveError}</p>}`.
  - `<button type="button" disabled={!changed || sending} className="min-h-[44px]">{t('저장')}</button>`, changed = draft.mode !== saved.mode || draft.attendance_basis !== saved.attendance_basis.
- 저장: draft.mode !== saved.mode 이고 draft.mode !== 'OFF' 이면 `if (!(await confirm({ message: t('켜면 오늘부터 연차가 법정 기준대로 생깁니다. 첫 연차가 기록되면 방식을 바꿀 수 없습니다. 진행할까요?') }))) return;`(`const confirm = useConfirm();`). 그다음 `const next = await v2Mutate<Settings>('/api/v2/hr/leave-accrual/settings', { method: 'PUT', body: JSON.stringify({ mode: draft.mode, attendance_basis: draft.attendance_basis }), companyId, branchId })` → saved = next, `toast.success(t('저장했습니다.'))`, `props.onPolicyChanged?.()`. 실패 → `setSaveError(leaveErrorText(t, code))`. 다음 저장을 누르면 saveError 를 지운다.
- 정책 목록: 지금 :10-14 를 그대로 아래에 둔다(`<h3>{t('휴가 정책')}</h3>` 와 목록). :15 HrPending 줄과 import 는 지운다.
- 파일 199줄 이하.

### §3 확인·보고·커밋
- verify 를 포그라운드로 끝까지 돌려 exit 0. 실패하면 구현을 고치고 다시. §1 단언은 바꾸지 않는다.
- REPORT_PGR167-S.md: §1 실패 확인 it 이름, 각 § 결과, verify 마지막 20줄.

## 허용
- LeavePolicyPanel.tsx 통째로 다시 쓰기(named export·props 유지), 새 시험 파일 만들기.
- 커밋:
git commit -m "feat(hr): PGR167-S 연차 설정 — 계산 방식·출근 기준 라디오, 시작일·잠김 띠, 켤 때 확인, 응답으로 갱신, 403 권한 문구"

## 금지
- owns 밖 수정 금지. 특히 src/components/hr/HrLeaveTab.tsx(레인 A), src/server/hr/leave/saveSettings.ts·settings.ts(서버 — 화면 레인은 서버를 안 고침), src/lib/hr/*.ts·src/hooks/hr/useLeaveBalance.ts(레인 F 산출물), src/components/hr/__tests__/hrTestSupport.ts:19-59(공용 목), src/locales/*.json(ko.json 에 없는 문구를 써야 할 때는 고치지 말고 REPORT 에 적고 멈춘다).
- PUT 본문에 mode·attendance_basis 밖 키 넣기 금지(src/server/hr/leave/saveSettings.ts:11-14 strict). 잠김일 때 화면에서 저장 버튼 전체를 막기 금지(출근 기준은 저장 가능).
- §1 단언·기대값 변경·삭제·skip·timeout 변경 금지. 서버 message 화면 표시 금지, `t(변수)` 금지, custom_permissions 직접 읽기 금지(view-inline-guard).
