---
intent: "PGR127-EHSSAVE: EHS 수정·서명이 항상 400 이고, 저장 한 번에 같은 자원을 세 번 쓴다. ① 범용 PATCH 는 row_version 필수 strict(src/app/api/v2/r/[resource]/[id]/route.ts:101~105)인데 위험성평가(src/components/ehs/RiskModal.tsx:47)·점검(InspectionModal.tsx:63)·사고(IncidentModal.tsx:49) 수정 본문과 반기 점검 서명(ReviewModal.tsx:74)에 row_version 이 없다. 목록 매핑(src/app/[lang]/ehs/page.tsx 의 fetchAll)이 행을 펼쳐 넘겨 initialData 에 row_version 이 이미 있다. ② 모달은 저장 뒤 onSubmit 과 onSave 를 둘 다 부르는데(RiskModal.tsx:55~56 등) EhsModals.tsx:64~65·71~72·78~79·85~86 이 두 곳에 같은 페이지 핸들러를 넘겨 핸들러가 두 번 돈다. ③ 페이지 핸들러(page.tsx:123~149)는 모달이 이미 쓴 자원을 화면용 키(workplace·title·summary·statement 등)로 다시 POST/PATCH 하는데 이 키들은 자원 스키마(src/server/resources/domains/groupware_service_ehs.ts:15~60, 전부 .strict())에 없어 항상 400 이고 응답도 보지 않는다. 저장은 모달이 범용 경로로 하고, 페이지 핸들러는 목록 다시 읽기만 남긴다"
risk: medium
base: b2e3f656
owns:
  - src/components/ehs/RiskModal.tsx
  - src/components/ehs/InspectionModal.tsx
  - src/components/ehs/IncidentModal.tsx
  - src/components/ehs/ReviewModal.tsx
  - src/components/ehs/EhsModals.tsx
  - src/app/[lang]/ehs/page.tsx
  - src/components/ehs/__tests__/ehs_row_version.ui.test.tsx
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all b2e3f656) + sonnet 조사. 네 모달을 렌더하는 곳은 EhsModals.tsx 하나이고(src grep — qms·warehouse 의 비슷한 이름은 다른 컴포넌트), EhsModals 를 렌더하는 곳은 page.tsx:175~180 과 시험 src/components/ehs/__tests__/ehs_modals.ui.test.tsx 다. 기존 시험은 onSaveRisk·onSaveReview 가 objectContaining 으로 한 번 이상 불렸는지(:86, :172)와 onSignReview('rev-001', {statement})(:190)만 보므로 콜백을 한 번만 부르게 해도 수정 없이 통과한다. src/app/[lang]/ehs/__tests__/ehs_dashboard.ui.test.tsx 는 목록 GET 4개(:168~183)만 본다. page.tsx 의 writeHeaders(:117~121)는 다섯 핸들러에서만 쓰이고(같은 파일 grep) v2AuthFetch 는 fetchAll(:54~57)이 계속 쓴다. 반기 점검 수정 본문(ReviewModal.tsx:52)은 기존 점검에 저장 버튼이 없어(ReviewModal.tsx 렌더부의 저장 버튼은 initialData 가 없을 때만 보인다) 화면에서 닿지 않으므로 이 계약에서 고치지 않는다. 사고·위험 자원은 editableStatuses 가 첫 상태뿐이라 진행된 건 수정은 서버가 계속 거부한다(사장님 결정 목록)"
tests_checked:
  - "src/components/ehs/__tests__/ehs_modals.ui.test.tsx 와 src/app/[lang]/ehs/__tests__/ehs_dashboard.ui.test.tsx 는 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts src/components/ehs/__tests__/ehs_row_version.ui.test.tsx src/components/ehs/__tests__/ehs_modals.ui.test.tsx "src/app/[lang]/ehs/__tests__/ehs_dashboard.ui.test.tsx" && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 1
open:
  - none
---

# PGR127-EHSSAVE — EHS 수정·서명에 row_version, 중복 저장 없애기

이 계약의 커밋 명령: `git commit -m "PGR127-EHSSAVE: EHS 수정·서명 본문에 row_version 을 싣고, 모달 콜백 이중 호출과 페이지의 중복·실패 쓰기를 없앰"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일 `src/components/ehs/__tests__/ehs_row_version.ui.test.tsx` 를 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 그 뒤 `npx vitest run -c vitest.ui.config.mts src/components/ehs/__tests__/ehs_row_version.ui.test.tsx` 를 포그라운드로 돌려 실패하는 시험 이름과 실패한 단언(expected/received)을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 4개 모두 실패.

```tsx
// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_01' }, currentViewBranchId: null }),
}));
vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));
vi.mock('@/lib/v2/client', () => ({ v2Mutate: vi.fn(async () => ({})) }));

import { v2Mutate } from '@/lib/v2/client';
import EhsModals from '../EhsModals';

const closed = {
  riskModalOpen: false, onCloseRisk: () => {}, selectedRisk: null,
  inspectionModalOpen: false, onCloseInspection: () => {}, selectedInspection: null,
  incidentModalOpen: false, onCloseIncident: () => {}, selectedIncident: null,
  reviewModalOpen: false, onCloseReview: () => {}, selectedReview: null,
};

const firstCall = () => {
  const [url, init] = vi.mocked(v2Mutate).mock.calls[0] as unknown as [string, { method: string; body: string }];
  return { url, method: init.method, body: JSON.parse(init.body) };
};

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

afterEach(() => {
  cleanup();
  vi.mocked(v2Mutate).mockClear();
});

describe('PGR127 EHS 수정·서명', () => {
  it('위험성평가 수정은 row_version 을 싣고 페이지 콜백을 한 번만 부른다', async () => {
    const onSaveRisk = vi.fn().mockResolvedValue(undefined);
    render(
      <EhsModals
        {...(closed as any)}
        riskModalOpen
        onSaveRisk={onSaveRisk}
        selectedRisk={{ id: 'rsk-1', risk_no: 'RSK-001', workplace: '제1도장공장', risk_factor: '유기용제 증기', severity: 3, probability: 2, countermeasure: '', countermeasure_status: 'PENDING', action_due_date: '2026-12-01', reassessment_date: '2026-12-15', row_version: '2' } as any}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSaveRisk).toHaveBeenCalled());
    await settle();
    expect(onSaveRisk).toHaveBeenCalledTimes(1);
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    expect(firstCall()).toEqual({ url: '/api/v2/r/ehs-risks/rsk-1', method: 'PATCH', body: { hazard: '유기용제 증기', likelihood: 2, impact: 3, row_version: '2' } });
  });

  it('사고 수정은 row_version 을 싣고 페이지 콜백을 한 번만 부른다', async () => {
    const onSaveIncident = vi.fn().mockResolvedValue(undefined);
    render(
      <EhsModals
        {...(closed as any)}
        incidentModalOpen
        onSaveIncident={onSaveIncident}
        selectedIncident={{ id: 'inc-1', incident_no: 'INC-001', title: '사다리 미끄러짐', incident_date: '2026-11-10T10:00', incident_type: 'NEAR_MISS', location: '원자재 창고', description: '발판 미끄러짐', immediate_action: '', root_cause: '', recurrence_prevention: '', status: 'REPORTED', row_version: '3' } as any}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSaveIncident).toHaveBeenCalled());
    await settle();
    expect(onSaveIncident).toHaveBeenCalledTimes(1);
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    expect(firstCall()).toEqual({
      url: '/api/v2/r/ehs-incidents/inc-1',
      method: 'PATCH',
      body: { equipment_id: null, occurred_at: new Date('2026-11-10T10:00').toISOString(), severity: 'NEAR_MISS', description: '사다리 미끄러짐: 발판 미끄러짐', row_version: '3' },
    });
  });

  it('점검 수정은 row_version 을 싣고 페이지 콜백을 한 번만 부른다', async () => {
    const onSaveInspection = vi.fn().mockResolvedValue(undefined);
    render(
      <EhsModals
        {...(closed as any)}
        inspectionModalOpen
        onSaveInspection={onSaveInspection}
        selectedInspection={{ id: 'insp-1', inspection_no: 'INSP-001', title: '11월 월간 안전점검', inspection_date: '2026-11-10', inspection_type: 'REGULAR', target_area: '가공라인 1-3', result: 'PASS', action_required_note: '', checklist: [], row_version: '4' } as any}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onSaveInspection).toHaveBeenCalled());
    await settle();
    expect(onSaveInspection).toHaveBeenCalledTimes(1);
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    const call = firstCall();
    expect(call.url).toBe('/api/v2/r/ehs-inspections/insp-1');
    expect(call.method).toBe('PATCH');
    expect(call.body.row_version).toBe('4');
    expect(Object.keys(call.body).sort()).toEqual(['equipment_id', 'inspected_on', 'result', 'row_version']);
  });

  it('반기 점검 서명은 row_version 을 싣는다', async () => {
    const onSignReview = vi.fn().mockResolvedValue(undefined);
    render(
      <EhsModals
        {...(closed as any)}
        reviewModalOpen
        onSignReview={onSignReview}
        isExecutive
        selectedReview={{ id: 'rev-001', company_code: 'COMP_01', branch_uid: 'b1', target_period: '2026 상반기', review_date: '2026-06-30', reviewer_id: 'u1', reviewer_name: '대표', reviewer_rank: '대표이사', summary: '상반기 완료', checklist: [], status: 'SUBMITTED', created_at: '', updated_at: '', row_version: '5' } as any}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '경영책임자 최종 서명 완료' }));
    await waitFor(() => expect(onSignReview).toHaveBeenCalledTimes(1));
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    const call = firstCall();
    expect(call.url).toBe('/api/v2/r/ehs-reviews/rev-001');
    expect(call.method).toBe('PATCH');
    expect(call.body.row_version).toBe('5');
    expect(Object.keys(call.body).sort()).toEqual(['conclusion', 'reviewed_at', 'row_version']);
  });
});
```

### §2 고칠 줄 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base b2e3f656 기준이다. 각 항목은 "파일:줄 의 찾을 줄 → 바꿀 줄" 이다.

1. src/components/ehs/RiskModal.tsx:47 `          ? { hazard: riskFactor, likelihood: Number(probability), impact: Number(severity) }` → `          ? { hazard: riskFactor, likelihood: Number(probability), impact: Number(severity), row_version: (initialData as any)?.row_version }`
2. src/components/ehs/InspectionModal.tsx:63 `          ? { inspected_on: inspectionDate, equipment_id: null, result: payloadResult }` → `          ? { inspected_on: inspectionDate, equipment_id: null, result: payloadResult, row_version: (initialData as any)?.row_version }`
3. src/components/ehs/IncidentModal.tsx:49 `          ? { equipment_id: null, occurred_at: occurredAt, severity: incidentType, description: `${title}: ${description}` }` → `          ? { equipment_id: null, occurred_at: occurredAt, severity: incidentType, description: `${title}: ${description}`, row_version: (initialData as any)?.row_version }`
4. src/components/ehs/ReviewModal.tsx:74 `        body: JSON.stringify({ reviewed_at: reviewedAt, conclusion: `${summary}\n[SIGNED] ${signStatement}` }),` → `        body: JSON.stringify({ reviewed_at: reviewedAt, conclusion: `${summary}\n[SIGNED] ${signStatement}`, row_version: (initialData as any)?.row_version }),`
5. src/components/ehs/EhsModals.tsx 의 네 줄을 지운다(각 줄 바로 위의 `onSubmit={...}` 줄은 그대로 둔다): :65 `        onSave={onSaveRisk}`, :72 `        onSave={onSaveInspection}`, :79 `        onSave={onSaveIncident}`, :86 `        onSave={onSaveReview}`.
6. src/app/[lang]/ehs/page.tsx:117~121 의 writeHeaders 다섯 줄(:117 `  const writeHeaders = () => ({` 부터 :121 `  });` 까지)과 그 아래 빈 줄 :122 를 지운다.
7. src/app/[lang]/ehs/page.tsx 의 다섯 핸들러를 각각 아래 한 줄로 바꾼다(블록 사이 빈 줄은 그대로).
   - :123~127 `  const handleSaveRisk = async (data: any) => {` 블록 → `  const handleSaveRisk = async () => { await fetchAll(); };`
   - :129~133 `  const handleSaveInspection = async (data: any) => {` 블록 → `  const handleSaveInspection = async () => { await fetchAll(); };`
   - :135~139 `  const handleSaveIncident = async (data: any) => {` 블록 → `  const handleSaveIncident = async () => { await fetchAll(); };`
   - :141~144 `  const handleSaveReview = async (data: any) => {` 블록 → `  const handleSaveReview = async () => { await fetchAll(); };`
   - :146~149 `  const handleSignReview = async (reviewId: string, data: any) => {` 블록 → `  const handleSignReview = async () => { await fetchAll(); };`
   그리고 다섯 한 줄 중 맨 위(handleSaveRisk) 바로 위에 주석 한 줄 `  // PGR127: 저장·서명은 각 모달이 범용 자원 경로로 한다(row_version 포함). 페이지는 목록만 다시 읽는다.` 를 넣는다.

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add src/components/ehs/RiskModal.tsx src/components/ehs/InspectionModal.tsx src/components/ehs/IncidentModal.tsx src/components/ehs/ReviewModal.tsx src/components/ehs/EhsModals.tsx "src/app/[lang]/ehs/page.tsx" src/components/ehs/__tests__/ehs_row_version.ui.test.tsx`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 새 시험 파일의 통과 수(4/4 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 파일, §2 의 항목 1~7, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 내용 바꾸기 금지 — §1 새 시험 밖에서 기대값·단언(toBe·toEqual·toContain)을 고치거나 지우거나 skip 하지 마라. src/components/ehs/__tests__/ehs_modals.ui.test.tsx:1 과 src/app/[lang]/ehs/__tests__/ehs_dashboard.ui.test.tsx:1 수정 금지. 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- row_version 을 1 로 하드코딩하거나 `?? 1`·`|| 1` 기본값을 넣지 마라. 등록(POST) 본문(:48·:64·:50 의 `:` 쪽 객체)에 row_version 을 넣지 마라.
- 모달 안의 `if (onSubmit) await onSubmit(payload);`·`if (onSave) await onSave(payload);` 줄(RiskModal.tsx:55~56, InspectionModal.tsx:67~68, IncidentModal.tsx:57~58, ReviewModal.tsx:56~57)과 모달 props 정의(:14~15)는 그대로 둔다 — 이중 호출은 EhsModals.tsx 에서만 끊는다.
- page.tsx:47~114 fetchAll·목록 매핑과 :175~180 EhsModals 렌더 줄 수정 금지. 서버 파일(src/server/resources/domains/groupware_service_ehs.ts:15~60, src/app/api/v2/r/[resource]/[id]/route.ts:101~105) 수정 금지. ReviewModal.tsx:52 수정 금지(화면에서 닿지 않는 경로).
- 마이그레이션 추가 금지. --no-verify 금지. owns 밖 파일 수정 금지.
