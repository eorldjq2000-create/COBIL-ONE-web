---
intent: "PGR126-CRMDEPT: ① 범용 자원 경로에는 DELETE 처리가 없다(src/app/api/v2/r/[resource]/[id]/route.ts 는 GET·PATCH 만 내보낸다, 같은 폴더에 cancel·transition 하위 경로). 그런데 고객사 삭제(src/components/sales/frames/crm/CrmCustomersTab.tsx:47)와 리드 삭제(src/components/sales/frames/crm/CrmLeadsTab.tsx:63)가 DELETE 를 불러 항상 실패한다. 두 자원은 cancellable(src/server/resources/domains/master.ts:42, master2_crm.ts:60)이라 범용 취소(POST …/cancel, 본문 { reason } 1~500자 strict)로 바꾼다. ② 고객사 수정이 항상 400 이다 — CrmCustomerModal.tsx:104 가 수정 때도 party_code 를 보내는데 거래처 updateSchema(master.ts:28~37, strict)에 party_code 가 없고 row_version 도 없다. 목록 정규화 readCustomer(CrmCustomersTab.tsx:12~23)가 row_version 을 버려 모달까지 오지 않는다. ③ 부서 수정이 두 번째부터 409 다 — 부서 목록 매핑(src/components/staff/departments/useDepartments.ts:32~42)이 row_version 을 버려 useDepartmentActions.ts:81 이 항상 1 을 보낸다"
risk: medium
base: b2e3f656
owns:
  - src/components/sales/frames/crm/CrmCustomersTab.tsx
  - src/components/sales/frames/crm/CrmLeadsTab.tsx
  - src/components/sales/frames/crm/CrmCustomerModal.tsx
  - src/components/staff/departments/types.ts
  - src/components/staff/departments/useDepartments.ts
  - src/components/staff/departments/useDepartmentActions.ts
  - src/components/sales/frames/crm/__tests__/crm_delete_edit.ui.test.tsx
  - src/components/staff/__tests__/dept_row_version.ui.test.tsx
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all b2e3f656). 범용 DELETE 호출부는 src grep \"method: ['\\\"]DELETE['\\\"]\" 의 /api/v2/r/ 4곳 — CertificationView.tsx:76 은 이미 cancel 을 먼저 부르고 실패 때만 DELETE 라 이 계약에서 뺀다, useClientPriceList.ts:55 는 기간·expected_rev 쿼리 형식이라 따로 조사한다. handleDelete 호출부: CrmCustomersTab.tsx 안의 삭제 버튼(title 삭제) 하나, CrmLeadsTab.tsx:155 하나. readCustomer 는 CrmCustomersTab.tsx:55 에서만 쓰이고, 수정 버튼(title 수정)이 정규화된 행을 CrmCustomerModal(CrmCustomersTab.tsx:131)의 customer 로 넘긴다. CrmCustomerModal 을 렌더하는 곳은 CrmCustomersTab 하나다. 범용 목록 행의 row_version 은 문자열이고 PGR124 로 범용 PATCH 가 문자열도 받는다. Department 타입(types.ts:3~13)을 쓰는 곳은 useDepartments·useDepartmentActions·DepartmentManagementSection 이고 필드 추가는 선택 필드라 다른 곳은 그대로 컴파일된다. 기존 시험 src/components/staff/__tests__/staffManagement.ui.test.tsx 는 부서 목록을 이름만 보고(:52~54, :101~107) 부서 삭제는 cancel 경로라 수정 없이 통과한다. CRM 세 화면을 렌더하는 기존 시험은 없다(src grep CrmCustomersTab·CrmLeadsTab·CrmCustomerModal --include=*.test.*). 화면 시험 설정 vitest.ui.config.mts:16 의 'src/components/**/__tests__/*.ui.test.tsx'"
tests_checked:
  - "src/components/staff/__tests__/staffManagement.ui.test.tsx 는 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts src/components/sales/frames/crm/__tests__/crm_delete_edit.ui.test.tsx src/components/staff/__tests__/dept_row_version.ui.test.tsx src/components/staff/__tests__/staffManagement.ui.test.tsx && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 1
open:
  - none
---

# PGR126-CRMDEPT — 고객사·리드 삭제를 취소 경로로, 고객사·부서 수정에 row_version 싣기

이 계약의 커밋 명령: `git commit -m "PGR126-CRMDEPT: 고객사·리드 삭제를 범용 취소로 바꾸고, 고객사 수정은 party_code 대신 row_version 을, 부서 목록은 row_version 을 유지함"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
아래 두 새 파일을 내용 그대로 만든다(한 글자도 바꾸지 마라). 그 뒤 `npx vitest run -c vitest.ui.config.mts src/components/sales/frames/crm/__tests__/crm_delete_edit.ui.test.tsx src/components/staff/__tests__/dept_row_version.ui.test.tsx` 를 포그라운드로 돌려 실패하는 시험 이름과 실패한 단언(expected/received)을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 5개 모두 실패.

새 파일 `src/components/sales/frames/crm/__tests__/crm_delete_edit.ui.test.tsx`:
```tsx
// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ appUser: { role: 'master' } }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/v2/client', () => ({ v2Mutate: vi.fn(async () => ({})) }));
vi.mock('@/lib/v2/authFetch', () => ({ v2AuthFetch: vi.fn() }));

import { v2Mutate } from '@/lib/v2/client';
import { CrmCustomersTab } from '../CrmCustomersTab';
import { CrmLeadsTab } from '../CrmLeadsTab';

const customerRow = { id: 'p-1', party_code: 'PT-1', legal_name: '(주)가나', tax_number: '1234567890', row_version: '2' };

beforeEach(() => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.mocked(v2Mutate).mockClear();
  vi.restoreAllMocks();
});

describe('PGR126 CRM 삭제·수정', () => {
  it('고객사 삭제는 범용 취소 경로에 사유를 보낸다', async () => {
    render(<CrmCustomersTab customers={[customerRow]} canWrite onRefresh={vi.fn()} />);
    fireEvent.click(screen.getByTitle('삭제'));
    await waitFor(() => expect(v2Mutate).toHaveBeenCalledTimes(1));
    expect(v2Mutate).toHaveBeenCalledWith('/api/v2/r/parties/p-1/cancel', { method: 'POST', body: JSON.stringify({ reason: '고객사 삭제' }) });
  });

  it('고객사 수정은 party_code 없이 목록 행의 row_version 을 보낸다', async () => {
    render(<CrmCustomersTab customers={[customerRow]} canWrite onRefresh={vi.fn()} />);
    fireEvent.click(screen.getByTitle('수정'));
    fireEvent.click(await screen.findByRole('button', { name: '저장' }));
    await waitFor(() => expect(v2Mutate).toHaveBeenCalledTimes(1));
    const [url, init] = vi.mocked(v2Mutate).mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect(url).toBe('/api/v2/r/parties/p-1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ row_version: '2', legal_name: '(주)가나', trade_name: '(주)가나', tax_number: '1234567890' });
  });

  it('리드 삭제는 범용 취소 경로에 사유를 보낸다', async () => {
    render(
      <CrmLeadsTab
        leads={[{ id: 'lead-1', lead_number: 'L-1', company_name: '가나상사', contact_name: '홍길동', status: 'NEW' }]}
        canWrite
        onRefresh={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(v2Mutate).toHaveBeenCalledTimes(1));
    expect(v2Mutate).toHaveBeenCalledWith('/api/v2/r/crm-leads/lead-1/cancel', { method: 'POST', body: JSON.stringify({ reason: '리드 삭제' }) });
  });
});
```

새 파일 `src/components/staff/__tests__/dept_row_version.ui.test.tsx`:
```tsx
// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { useDepartments } from '@/components/staff/departments/useDepartments';
import { useDepartmentActions } from '@/components/staff/departments/useDepartmentActions';

afterEach(() => cleanup());

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

describe('PGR126 부서 row_version', () => {
  it('부서 목록은 응답의 row_version 을 버리지 않는다', async () => {
    const apiFetch = vi.fn(async () => json({ rows: [{ id: 'dept-001', name: '개발부', row_version: '3' }], total: 1, limit: 200, offset: 0 }));
    const { result } = renderHook(() => useDepartments({ appUser: { company_code: 'C1', role: 'master' } as any, companyBranches: ['본사'], apiFetch }));
    await waitFor(() => expect(result.current.departments).toHaveLength(1));
    expect(result.current.departments[0].row_version).toBe('3');
  });

  it('부서 수정은 행의 row_version 을 그대로 보낸다', async () => {
    const apiFetch = vi.fn(async () => json({ id: 'dept-001', row_version: '4' }));
    const { result } = renderHook(() =>
      useDepartmentActions({
        apiFetch,
        formValues: { branch: '', deptName: '개발2부', headUid: '', executiveUid: '', allowedModules: [] },
        setEditingDept: vi.fn(), setIsSubmitting: vi.fn(), setSelectedDeptForMembers: vi.fn(), setShowCreateModal: vi.fn(), t: (k: string) => k,
      })
    );
    await act(async () => {
      await result.current.handleUpdateDepartment({ preventDefault: vi.fn() } as any, { id: 'dept-001', dept_name: '개발부', branch: '', head_uid: null, member_uids: [], row_version: '3' });
    });
    expect(apiFetch).toHaveBeenCalledTimes(1);
    const [url, init] = apiFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v2/r/departments/dept-001');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({ name: '개발2부', head_member_id: null, row_version: '3' });
  });
});
```

### §2 고칠 줄 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base b2e3f656 기준이다. 각 항목은 "파일:줄 의 찾을 줄 → 바꿀 줄" 이다. 한 줄을 두 줄로 늘리는 항목은 찾을 줄을 그대로 두고 그 바로 아래에 한 줄을 넣는다.

1. src/components/sales/frames/crm/CrmCustomersTab.tsx:21 `    status: c.status || "ACTIVE",` 는 그대로 두고 그 바로 아래(:22 `  };` 위)에 `    row_version: c.row_version,` 한 줄을 넣는다.
2. src/components/sales/frames/crm/CrmCustomersTab.tsx:47 `      await v2Mutate(`/api/v2/r/parties/${id}`, { method: "DELETE" });` → `      await v2Mutate(`/api/v2/r/parties/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason: "고객사 삭제" }) });`
3. src/components/sales/frames/crm/CrmLeadsTab.tsx:63 `      await v2Mutate(`/api/v2/r/crm-leads/${leadId}`, { method: "DELETE" });` → `      await v2Mutate(`/api/v2/r/crm-leads/${leadId}/cancel`, { method: "POST", body: JSON.stringify({ reason: "리드 삭제" }) });`
4. src/components/sales/frames/crm/CrmCustomerModal.tsx:104 `          party_code: partyCode,` → `          ...(isEdit ? { row_version: customer.row_version } : { party_code: partyCode }),`
5. src/components/staff/departments/types.ts:12 `  created_at?: string` 는 그대로 두고 그 바로 아래(:13 `}` 위)에 `  row_version?: number | string` 한 줄을 넣는다.
6. src/components/staff/departments/useDepartments.ts:41 `              created_at: document.created_at,` 는 그대로 두고 그 바로 아래(:42 `            }))` 위)에 `              row_version: document.row_version,` 한 줄을 넣는다.
7. src/components/staff/departments/useDepartmentActions.ts:81 `          row_version: (editingDept as any).row_version ?? 1,` → `          row_version: editingDept.row_version,`

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add src/components/sales/frames/crm/CrmCustomersTab.tsx src/components/sales/frames/crm/CrmLeadsTab.tsx src/components/sales/frames/crm/CrmCustomerModal.tsx src/components/staff/departments/types.ts src/components/staff/departments/useDepartments.ts src/components/staff/departments/useDepartmentActions.ts src/components/sales/frames/crm/__tests__/crm_delete_edit.ui.test.tsx src/components/staff/__tests__/dept_row_version.ui.test.tsx`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 두 새 시험 파일의 통과 수(5/5 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 두 새 시험 파일, §2 의 일곱 곳, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 내용 바꾸기 금지 — §1 새 시험 밖에서 기대값·단언(toBe·toEqual·toContain)을 고치거나 지우거나 skip 하지 마라. src/components/staff/__tests__/staffManagement.ui.test.tsx:1 수정 금지. 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- row_version 을 1 로 하드코딩하거나 `?? 1`·`|| 1` 기본값을 넣지 마라(행 값을 그대로 넘긴다). 수정 본문에 party_code 를 남기지 마라. 등록(POST) 본문의 party_code 는 그대로 둔다.
- 서버 파일 수정 금지 — src/app/api/v2/r/[resource]/[id]/route.ts:62 에 DELETE 를 더하지 마라. src/server/resources/domains/master.ts:28~37 updateSchema 를 넓히지 마라(party_code 를 더하지 마라).
- src/components/certifications/CertificationView.tsx:76 과 src/hooks/sales/useClientPriceList.ts:55 수정 금지(이 계약 범위 밖). CrmLeadsTab.tsx:19~35 의 상태 변경(handleStatusChange) 수정 금지(사장님 결정 대기). CrmCustomerModal.tsx:100 partyCode 계산 줄과 :105~107 수정 금지.
- 마이그레이션 추가 금지. --no-verify 금지. owns 밖 파일 수정 금지.
