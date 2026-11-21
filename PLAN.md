---
intent: "PGR166-LVFS2: 화면의 옛 Firestore 휴가 경로 3곳을 PG 로 옮긴다 — (1) 직원 편집의 입사일·잔여 연차 표시(JoinDateField)를 옛 /api/hr/leave/balance 대신 PG /api/v2/hr/leave-balance 로 읽고, (2) 인사 휴가 작성 모달(HrLeaveFormModal)에 본인 신청 모드(mode='submit', PG /api/v2/hr/me/leave-requests, 바로 SUBMITTED)를 더하고, (3) 결재 작성(ApprovalFormModal)에서 '휴가신청서'를 고르면 지금 503 으로 깨지는 결재 엔진 대신 그 본인 신청 모달을 연다. 승인·반려는 이미 PG 전이(HrLeaveTab)다. 다른 결재 양식 흐름은 그대로. 사장님 D3(본인만 신청)·'회사 입장에서는 딱 법만큼'"
risk: medium
base: "452fae0c"
owns:
  - src/components/staff/JoinDateField.tsx
  - src/components/staff/__tests__/JoinDateField.ui.test.tsx
  - src/components/hr/HrLeaveFormModal.tsx
  - src/components/hr/__tests__/hrLeaveSubmit.ui.test.tsx
  - src/components/approval/ApprovalFormModal.tsx
  - src/components/approval/__tests__/approvalLeavePg.ui.test.tsx
  - REPORT_PGR166-LVFS2.md
owns_source: "클로드 확인(레인 lane/pgr166-lvfs, 11-21). JoinDateField.tsx(189줄): :7 useApiClient import, :24 apiFetch, :57-77 loadBalance(옛 /api/hr/leave/balance?uid=, data.join_date·annual/monthly.available_hours), :86·:109 저장은 /api/hr/staff(바꾸지 않음). 부모는 StaffEditModal.tsx:85 하나, targetUser 는 useStaffManagement.ts:77-93 이 PG /api/v2/r/employees 행을 uid: d.id 로 매핑한 것이라 targetUser.uid 가 PG 직원 id 다. PG 잔여 응답 형태 src/server/hr/leave/balance.ts:21-25(hired_on·mode 는 HIRE_DATE·FISCAL_JAN1·OFF 중 하나·annual/monthly 는 BucketBalance 또는 null, available_hours), OFF 이거나 정책 없으면 :66-68 annual·monthly 둘 다 null. 라우트 src/app/api/v2/hr/leave-balance/route.ts(GET employee_id uuid). HrLeaveFormModal.tsx(60줄): :15-18 inputSchema, :24 useV2Mutation('leave-requests'), :31 본인 직원 찾기, :37 초안 생성, :43·:46 제목 '휴가 초안 작성', :51 정책 목록, :56 '초안 저장'. 본인 신청 서버 src/app/api/v2/hr/me/leave-requests/route.ts POST {leave_policy_id, starts_on, ends_on, units} strict, 신청 불가 종류 403 LEAVE_TYPE_NOT_REQUESTABLE. 신청 가능 판정 src/lib/hr/leaveTypes.ts:71 normalizeLeaveType·:89 isRequestableLeaveType. ApprovalFormModal.tsx(179줄): :12 useApprovalFormSubmit, :44 docType, :89 `if (!isOpen) return null;`, :106-115 양식 select(id approvalformmodal-select-1, DOC_TYPES 에 '휴가신청서'), :125-137 LeaveFormSection 분기. 지금 휴가신청서 제출은 approvalActions.ts:94 LEAVE_REQUEST → :119 /api/v2/engines/approval/submit 인데 엔진(documentAccess lockSource·completion.ts:22-31)이 발주·재고만 받아 503 APPROVAL_SOURCE_UNSUPPORTED 로 깨진다. 이 파일들을 import 하는 시험: src/components/hr/__tests__/hrLeave.ui.test.tsx, src/components/approval/__tests__/w4ApprovalFormSubmit.ui.test.tsx, src/lib/v2/__tests__/idem_b4_deps.ui.test.tsx(셋 다 바꾸지 않고 통과해야 함). scripts/harness/view-inline-guard.mjs:40 이 JoinDateField 를 대상으로 본다(권한 판정 줄은 안 바꾼다)."
tests_checked:
  - "src/components/hr/__tests__/hrLeave.ui.test.tsx:16-31 — 초안 모드(기본) 그대로: 제목·'초안 저장' 버튼·/api/v2/r/leave-requests 쓰기 본문 employee_id 포함. 바꾸지 않는다"
  - "src/components/approval/__tests__/w4ApprovalFormSubmit.ui.test.tsx — 기안서 기본 양식으로 v2 결재 엔진 제출. 바꾸지 않는다(휴가 아닌 양식 회귀 확인)"
  - "src/lib/v2/__tests__/idem_b4_deps.ui.test.tsx:77-110 — ApprovalFormModal 제목 입력 유지. 바꾸지 않는다"
verify: npx vitest run -c vitest.ui.config.mts src/components/staff/__tests__/JoinDateField.ui.test.tsx src/components/hr/__tests__/hrLeaveSubmit.ui.test.tsx src/components/approval/__tests__/approvalLeavePg.ui.test.tsx src/components/hr/__tests__/hrLeave.ui.test.tsx src/components/approval/__tests__/w4ApprovalFormSubmit.ui.test.tsx src/lib/v2/__tests__/idem_b4_deps.ui.test.tsx && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR166-LVFS2 — 화면 휴가 경로 PG 로

## 할 일

### §1 실패하는 시험 먼저 — 새 파일 3개를 아래 내용 그대로 만든다
만든 뒤 §2~§4 전에 `npx vitest run -c vitest.ui.config.mts src/components/staff/__tests__/JoinDateField.ui.test.tsx src/components/hr/__tests__/hrLeaveSubmit.ui.test.tsx src/components/approval/__tests__/approvalLeavePg.ui.test.tsx` 를 한 번 돌려 실패를 확인하고 REPORT 에 실패한 it 이름을 적는다.

#### §1-a src/components/staff/__tests__/JoinDateField.ui.test.tsx
```tsx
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
```

#### §1-b src/components/hr/__tests__/hrLeaveSubmit.ui.test.tsx
```tsx
import './hrTestSupport';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { network } from './hrTestSupport';
import { branchId, companyId, projectId } from './hrFixtures';
import { HrLeaveFormModal } from '../HrLeaveFormModal';

afterEach(cleanup);

function selfApi(status = 201) {
  const api = network();
  const base = api.fetcher;
  const self = vi.fn(async (_path: string, _init?: RequestInit) => Response.json(
    status < 400 ? { id: 'lr-1', status: 'SUBMITTED' } : { error: { code: 'LEAVE_TYPE_NOT_REQUESTABLE' } }, { status }));
  vi.stubGlobal('fetch', vi.fn(async (path: string | URL | Request, init?: RequestInit) =>
    new URL(String(path), 'https://example.test').pathname === '/api/v2/hr/me/leave-requests'
      ? self(String(path), init) : base(path, init)));
  return { api, self };
}

async function fill() {
  await screen.findByRole('option', { name: '기본 연차' });
  fireEvent.change(screen.getByLabelText('휴가 정책'), { target: { value: projectId } });
  fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2026-12-01' } });
  fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '2026-12-01' } });
  fireEvent.change(screen.getByLabelText('사용 단위 (정책 기준)'), { target: { value: '1' } });
}

it('신청 모드는 본인 신청 경로로 employee_id 없이 한 번 보내고, 일반 휴가 행 쓰기는 0회, 성공하면 닫는다', async () => {
  const { api, self } = selfApi();
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  render(<HrLeaveFormModal isOpen mode="submit" onClose={onClose} onSubmit={onSubmit} />);
  expect(screen.getByRole('dialog', { name: '휴가 신청' })).toBeTruthy();
  await fill();
  fireEvent.click(screen.getByRole('button', { name: '신청' }));
  await waitFor(() => expect(self).toHaveBeenCalledTimes(1));
  const [url, init] = self.mock.calls[0];
  expect(url).toBe('/api/v2/hr/me/leave-requests');
  expect(init?.method).toBe('POST');
  expect(JSON.parse(String(init?.body))).toEqual({ leave_policy_id: projectId, starts_on: '2026-12-01', ends_on: '2026-12-01', units: '1' });
  const headers = new Headers(init?.headers);
  expect(headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
  expect(headers.get('x-company-id')).toBe(companyId);
  expect(headers.get('x-branch-id')).toBe(branchId);
  expect(api.writes()).toHaveLength(0);
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(onSubmit).toHaveBeenCalledTimes(1);
});

it('본인 신청이 거부되면(403) 알림을 보이고 닫지 않는다', async () => {
  const { self } = selfApi(403);
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  render(<HrLeaveFormModal isOpen mode="submit" onClose={onClose} onSubmit={onSubmit} />);
  await fill();
  fireEvent.click(screen.getByRole('button', { name: '신청' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(self).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
  expect(onSubmit).not.toHaveBeenCalled();
});

it.each(['draft', 'submit'] as const)('%s 모드 모두 신청할 수 없는 휴가 종류(무단결근)는 정책 목록에서 뺀다', async (mode) => {
  const { api } = selfApi();
  api.rows['leave-policies'].push({ ...api.rows['leave-policies'][0], id: '77777777-7777-4777-8777-777777777777',
    code: 'UNEXCUSED_ABSENCE', name: '무단결근' });
  render(<HrLeaveFormModal isOpen mode={mode} onClose={() => undefined} onSubmit={() => undefined} />);
  expect(await screen.findByRole('option', { name: '기본 연차' })).toBeTruthy();
  expect(screen.queryByRole('option', { name: '무단결근' })).toBeNull();
});
```

#### §1-c src/components/approval/__tests__/approvalLeavePg.ui.test.tsx
```tsx
// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
const submitDoc = vi.hoisted(() => vi.fn());
const formData = vi.hoisted(() => ({
  availableStaff: [], selectedApproverIds: [], setSelectedApproverIds: vi.fn(),
  handleApproverSelect: vi.fn(), handleRemoveApprover: vi.fn(), idempotencyKey: 'idem-1',
}));

vi.mock('sonner', () => ({ toast }));
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (value: string) => value, formatCurrency: (value: number) => `${value} 원` }),
}));
vi.mock('@/components/approval/approval-form/useApprovalFormData', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useApprovalFormData: () => formData,
}));
vi.mock('@/hooks/approval-dashboard/approvalActions', () => ({ createApprovalDocAction: submitDoc }));
vi.mock('@/components/hr/HrLeaveFormModal', () => ({
  HrLeaveFormModal: (props: { isOpen: boolean; mode?: string; onClose: () => void; onSubmit: (data: unknown) => void }) => (
    <div role="dialog" aria-label="휴가 신청 대역">
      <span>{'mode:' + props.mode}</span>
      <button type="button" onClick={() => { props.onSubmit({}); props.onClose(); }}>대역 신청 완료</button>
      <button type="button" onClick={props.onClose}>대역 닫기</button>
    </div>
  ),
}));

import ApprovalFormModal from '@/components/approval/ApprovalFormModal';

const appUser = { uid: 'user_123', company_code: 'COMP_001', user_name: '홍길동', branch: '본사', role: 'member', rank: '대리' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'INVALID_REQUEST' }, { status: 400 })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const pickLeave = () => fireEvent.change(screen.getByLabelText('결재 문서 양식 *'), { target: { value: '휴가신청서' } });

it('휴가신청서를 고르면 결재 엔진 대신 PG 본인 신청 모달(mode=submit)을 연다', () => {
  render(<ApprovalFormModal isOpen onClose={vi.fn()} appUser={appUser} />);
  pickLeave();
  expect(screen.getByRole('dialog', { name: '휴가 신청 대역' })).toBeTruthy();
  expect(screen.getByText('mode:submit')).toBeTruthy();
  expect(screen.queryByRole('form', { name: 'approval-form' })).toBeNull();
  expect(submitDoc).not.toHaveBeenCalled();
});

it('휴가 신청을 마치면 성공 알림 한 번과 결재 모달 닫기 한 번', () => {
  const onClose = vi.fn();
  render(<ApprovalFormModal isOpen onClose={onClose} appUser={appUser} />);
  pickLeave();
  fireEvent.click(screen.getByRole('button', { name: '대역 신청 완료' }));
  expect(toast.success).toHaveBeenCalledTimes(1);
  expect(toast.success).toHaveBeenCalledWith('휴가를 신청했습니다. 승인은 인사 > 휴가에서 진행됩니다.');
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(submitDoc).not.toHaveBeenCalled();
});

it('휴가 모달만 닫으면 결재 작성으로 돌아오고 양식은 기안서, 결재 모달은 닫지 않는다', () => {
  const onClose = vi.fn();
  render(<ApprovalFormModal isOpen onClose={onClose} appUser={appUser} />);
  pickLeave();
  fireEvent.click(screen.getByRole('button', { name: '대역 닫기' }));
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole('form', { name: 'approval-form' })).toBeTruthy();
  expect((screen.getByLabelText('결재 문서 양식 *') as HTMLSelectElement).value).toBe('기안서');
});

it('휴가 아닌 양식은 예전 결재 작성 화면 그대로', () => {
  render(<ApprovalFormModal isOpen onClose={vi.fn()} appUser={appUser} />);
  expect(screen.getByRole('form', { name: 'approval-form' })).toBeTruthy();
  expect(screen.queryByRole('dialog', { name: '휴가 신청 대역' })).toBeNull();
});
```

### §2 src/components/staff/JoinDateField.tsx — 잔여·입사일 읽기만 PG 로
1. :7 `import { useApiClient } from "@/lib/apiClient";` 바로 아래에 두 줄.
```tsx
import { v2Fetch } from "@/lib/v2/client";
import { useHrScope } from "@/hooks/hr/useHrScope";
```
2. :17 `}`(JoinDateFieldProps 인터페이스 끝) 바로 아래에 한 줄.
```tsx
type BalanceView = { hired_on: string | null; mode: string; annual: { available_hours: number } | null; monthly: { available_hours: number } | null };
```
3. :24 `const apiFetch = useApiClient();` 바로 아래에 한 줄.
```tsx
  const { companyId, branchId, enabled: scopeReady } = useHrScope().context;
```
4. :57 `const targetUid = targetUser?.uid;` 부터 :77 `}, [apiFetch, targetUid, calculateTenure]);` 까지를 아래로 바꾼다.
```tsx
  // 직원 목록이 PG employees 라 targetUser.uid 는 PG 직원 id 다(useStaffManagement). 입사일·잔여는 PG 잔여 API 로 본다(PGR166)
  const targetUid = targetUser?.uid;
  const loadBalance = useCallback(async () => {
    if (!targetUid || !scopeReady) return;
    try {
      const data = await v2Fetch<BalanceView>(`/api/v2/hr/leave-balance?employee_id=${encodeURIComponent(targetUid)}`, { companyId, branchId });
      const jd = data.hired_on || null;
      setJoinDate(jd || "");
      setOriginalDate(jd);
      if (jd) {
        setTenureInfo(calculateTenure(jd));
        if (data.mode === "OFF" || (!data.annual && !data.monthly)) setBalanceInfo(tRef.current("연차 자동계산 꺼짐"));
        else setBalanceInfo(`${tRef.current("현재 잔여 연차")} ${formatDaysAndHours((data.annual?.available_hours ?? 0) + (data.monthly?.available_hours ?? 0))}`);
      } else {
        setTenureInfo("");
        setBalanceInfo("");
      }
    } catch {}
  }, [targetUid, scopeReady, companyId, branchId, calculateTenure]);
```
handleSave·handleClear(:81-127, /api/hr/staff 저장)·화면 JSX(:129-188)·권한 판정(:33-40)은 그대로 둔다.

### §3 src/components/hr/HrLeaveFormModal.tsx — 파일 전체를 아래로 바꾼다
초안 모드(기본값)는 제목·문구·버튼·쓰기 경로가 예전과 같다. 본인 신청 모드만 새 경로를 쓴다. 보내는 동안(sending) 신청 버튼을 잠가 중복 클릭을 막고, Idempotency-Key 는 v2Mutate 가 붙인다.
```tsx
'use client';

import { useState } from 'react';
import { z } from 'zod';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { v2Mutate } from '@/lib/v2/client';
import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
import { policySchema } from '@/hooks/hr/hrSchemas';
import { isRequestableLeaveType, normalizeLeaveType } from '@/lib/hr/leaveTypes';

interface HrLeaveFormModalProps {
  isOpen: boolean; onClose: () => void; onSubmit: (data: any) => void;
  leaveForm?: any; setLeaveForm?: React.Dispatch<React.SetStateAction<any>>;
  // draft: 인사 화면 초안(/api/v2/r/leave-requests, DRAFT). submit: 본인 신청(/api/v2/hr/me/leave-requests, 바로 SUBMITTED)
  mode?: 'draft' | 'submit';
}
const fields = { leave_policy_id: z.uuid(), starts_on: z.iso.date(), ends_on: z.iso.date(),
  units: z.string().regex(/^\d{1,6}(\.\d{1,4})?$/).refine(value => Number(value) > 0) };
const inputSchema = z.object({ employee_id: z.uuid(), ...fields }).strict()
  .refine(value => value.ends_on >= value.starts_on);
const selfSchema = z.object(fields).strict().refine(value => value.ends_on >= value.starts_on);
// 무단결근·쟁의처럼 판정 전용 종류는 신청 목록에서 뺀다(서버 me 경로 403 LEAVE_TYPE_NOT_REQUESTABLE 과 같은 기준)
const requestable = (code: string) => normalizeLeaveType(code) === null || isRequestableLeaveType(code);

export function HrLeaveFormModal({ isOpen, onClose, onSubmit, mode = 'draft' }: HrLeaveFormModalProps) {
  const { t } = useLanguage();
  const employees = useHrRows('employees', employeeSchema, {}, isOpen);
  const policies = useHrRows('leave-policies', policySchema, {}, isOpen);
  const mutation = useV2Mutation('leave-requests', employees.context);
  const [policyId, setPolicyId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [units, setUnits] = useState('');
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  if (!isOpen) return null;
  const isSubmit = mode === 'submit';
  const heading = isSubmit ? t('휴가 신청') : t('휴가 초안 작성');
  const employee = employees.data?.find(item => item.member_id === employees.memberId);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFailed(false);
    try {
      if (!employee || !employees.context.enabled) throw new Error('직원 정보를 확인하세요.');
      const draft = { leave_policy_id: policyId, starts_on: start, ends_on: end, units };
      if (isSubmit) {
        setSending(true);
        await v2Mutate('/api/v2/hr/me/leave-requests', { method: 'POST', body: JSON.stringify(selfSchema.parse(draft)),
          companyId: employees.context.companyId, branchId: employees.context.branchId });
      } else {
        await mutation.mutate(inputSchema.parse({ employee_id: employee.id, ...draft }));
      }
      onSubmit({ employee_id: employee.id, ...draft });
      onClose();
    } catch { setFailed(true); } finally { setSending(false); }
  };
  return <ModalPortal><div role="dialog" aria-modal="true" aria-label={heading}
    className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
    <form onSubmit={submit} className="bg-white dark:bg-neutral-900 p-6 rounded-xl grid gap-3 max-w-md">
      <h2>{heading}</h2>
      <p>{isSubmit ? t('승인은 휴가 승인 권한자가 인사 > 휴가 화면에서 합니다.') : t('사유·시간별 자동 차감은 준비 중입니다.')}</p>
      {(failed || employees.error || policies.error) && <p role="alert">{t('휴가 저장에 실패했습니다. 입력과 직원 연결 정보를 확인하세요.')}</p>}
      <label>{t('휴가 정책')}<select required value={policyId} onChange={event => setPolicyId(event.target.value)}>
        <option value="">{t('선택하세요')}</option>
        {policies.data?.filter(policy => requestable(policy.code)).map(policy => <option key={policy.id} value={policy.id}>{policy.name}</option>)}
      </select></label>
      <label>{t('시작일')}<input required type="date" value={start} onChange={event => setStart(event.target.value)} /></label>
      <label>{t('종료일')}<input required type="date" min={start} value={end} onChange={event => setEnd(event.target.value)} /></label>
      <label>{t('사용 단위 (정책 기준)')}<input required type="number" min="0.0001" step="0.0001" value={units} onChange={event => setUnits(event.target.value)} /></label>
      <button type="submit" disabled={mutation.loading || sending || !employee || !policyId || !start || !end || !units.trim()} className="min-h-[44px] border rounded">{isSubmit ? t('신청') : t('초안 저장')}</button>
      <button type="button" onClick={onClose} className="min-h-[44px] border rounded">{t('닫기')}</button>
    </form>
  </div></ModalPortal>;
}
```

### §4 src/components/approval/ApprovalFormModal.tsx — 휴가신청서만 본인 신청 모달로
1. :14 `import ModalPortal from '@/components/common/ModalPortal';` 바로 아래에 두 줄.
```tsx
import { HrLeaveFormModal } from '@/components/hr/HrLeaveFormModal';
import { toast } from 'sonner';
```
2. :89 `if (!isOpen) return null;` 바로 아래(빈 줄 다음 `return (` 위)에 아래 블록.
```tsx
  // 휴가는 결재 엔진(발주·재고 전용, 휴가는 503) 대신 PG 본인 신청으로 간다. 승인·반려는 인사 > 휴가의 휴가 승인 전이(PGR166)
  if (docType === '휴가신청서') {
    return (
      <HrLeaveFormModal
        isOpen
        mode="submit"
        onClose={() => setDocType('기안서')}
        onSubmit={() => { toast.success(t('휴가를 신청했습니다. 승인은 인사 > 휴가에서 진행됩니다.')); onClose(); }}
      />
    );
  }
```
그 밖의 줄(:125-137 LeaveFormSection 분기 포함)은 그대로 둔다. useApprovalFormSubmit.ts·approvalActions.ts·LeaveFormSection.tsx 는 owns 밖이라 바꾸지 않는다.

### §5 확인·보고·커밋
- verify(프론트매터)를 포그라운드로 한 번에 돌려 exit 0 을 확인한다.
- REPORT_PGR166-LVFS2.md 에: §1 실패한 it 이름, 바꾼 파일별 줄 수(앞→뒤), verify 각 단계 결과(시험 파일 수·시험 수).
- git add 로 owns 파일만 넣고 아래 메시지로 커밋한다.

## 허용
- §1 시험의 mock 경로·타입 표기가 tsc·vitest 에서 틀리면 경로·타입 표기만 고친다(it 이름·단언 수·기대값은 그대로).
- tsc 가 §3 의 `employees.context.branchId` 타입(null 허용)으로 실패하면 그 인자에만 `?? null` 을 붙인다.
- git commit -m "feat(hr): PGR166 화면 휴가 경로 PG 로 — 입사일·잔여는 PG 잔여 API, 결재의 휴가신청서는 PG 본인 신청 모달(바로 제출), 신청 불가 종류는 목록에서 뺌, 초안 모드·다른 결재 양식은 그대로"

## 보고
REPORT_PGR166-LVFS2.md(owns). 위 §5 항목만.

## 금지
- hrLeave.ui.test.tsx·w4ApprovalFormSubmit.ui.test.tsx·idem_b4_deps.ui.test.tsx 등 기존 시험 수정 금지. 단언 삭제·완화·skip 금지.
- 초안 모드의 제목 '휴가 초안 작성'·버튼 '초안 저장'·쓰기 경로 /api/v2/r/leave-requests(HrLeaveFormModal.tsx:37) 변경 금지.
- JoinDateField 의 저장·지우기(/api/hr/staff, JoinDateField.tsx:86·:109)와 권한 판정(:33-40) 변경 금지. 옛 /api/hr/leave/balance 로 되돌아가는 대체 경로 추가 금지.
- ApprovalFormModal 에서 휴가 아닌 양식의 제출(createApprovalDocAction·useApprovalFormSubmit) 변경 금지. LeaveFormSection·approvalActions.ts 의 휴가 분기 삭제 금지(정리는 다음 계약).
- 새 H 연차 화면(설정·잔여·조정) 만들기 금지. 다른 세션 파일(src/server/hr/leave/**, src/app/api/v2/hr/me/leave-requests/route.ts, src/server/resources/**, src/app/api/v2/r/**, src/server/http/defineRoute.ts, src/lib/holidays/koreanHolidays.ts) 변경 금지.
- fetch 직접 호출 추가 금지(v2Fetch·v2Mutate 만). 오류 문구에 err.message·응답 원문을 넣지 않는다.
- owns 밖 파일 수정 금지. --no-verify 금지. BOM 금지.
