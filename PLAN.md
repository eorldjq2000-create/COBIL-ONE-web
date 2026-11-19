---
intent: "PGR125-QMSAPPR: ① LOT 보류 해제가 항상 실패한다 — src/components/qms/useQmsDashboard.ts:127~131 이 범용 PATCH(src/app/api/v2/r/[resource]/[id]/route.ts:101~105, row_version 필수 strict)에 row_version 없이, released_at 을 날짜만('YYYY-MM-DD') 보낸다. quality-holds 의 released_at 은 오프셋 있는 시각만 받는다(src/server/resources/domains/quality_finance_claims.ts:9, quality_finance_values.ts:7 z.iso.datetime({ offset: true })). 해제 버튼(src/components/qms/tabs/QmsHoldsTab.tsx:142)은 id 만 넘겨 행의 row_version 이 훅까지 오지 않는다. ② 결재 양식 삭제가 항상 실패한다 — src/components/approval/ApprovalFormManage.tsx:85~91 이 범용 취소(src/app/api/v2/r/[resource]/[id]/cancel/route.ts:13~16, reason 필수 strict)에 본문 없이 보낸다. 두 곳 모두 오류 본문 { error: { code, message } } 를 그대로 Error 에 넣어 '[object Object]' 를 띄우는 곳(ApprovalFormManage.tsx:94)도 고친다"
risk: medium
base: c7096abf
owns:
  - src/components/qms/useQmsDashboard.ts
  - src/components/qms/tabs/QmsHoldsTab.tsx
  - src/components/approval/ApprovalFormManage.tsx
  - src/components/approval/__tests__/w4ApprovalFormManage.ui.test.tsx
  - src/components/qms/__tests__/qms_hold_release.ui.test.tsx
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all c7096abf) + sonnet 조사. handleReleaseHold(useQmsDashboard.ts:125)의 호출부는 QmsDashboardView.tsx:109 가 QmsHoldsTab 의 onReleaseHold 로 넘기는 한 곳이고, QmsHoldsTab 안의 호출은 :142 하나다. 보류 행(holds)은 useQmsData.ts:56 v2List('quality-holds') 의 범용 목록 행이라 row_version(문자열)이 실려 온다(src/server/resources/sql.ts:28~30). 문자열 row_version 은 PGR124-RVSTR 로 범용 PATCH 가 받는다 — 이 계약은 받은 값을 그대로 넘긴다. quality-holds 의 updateSchema(quality_finance_claims.ts:44~52)는 reason·released_at·released_by 를 받는다. handleDeleteForm(ApprovalFormManage.tsx:82)의 호출부는 같은 파일 :131 onDelete 하나다. approval-definitions 는 cancellable(src/server/resources/domains/hr_approval_appr.ts:18~28). 기존 시험 src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx:68~72 는 onReleaseHold={vi.fn()} 으로 해제된 행의 버튼 비활성만 보고, src/components/approval/__tests__/w4ApprovalFormManage.ui.test.tsx:124~140 은 취소 URL 과 method 만 objectContaining 으로 본다 — 둘 다 수정 없이 통과한다. 화면 시험 설정은 vitest.ui.config.mts:16 의 'src/components/**/__tests__/*.ui.test.tsx'"
tests_checked:
  - "src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx 는 수정 없이 통과해야 한다(onReleaseHold 는 vi.fn)"
  - "src/components/approval/__tests__/w4ApprovalFormManage.ui.test.tsx 의 기존 단언은 그대로 두고 §3 의 두 줄만 더한다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts src/components/qms/__tests__/qms_hold_release.ui.test.tsx src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx src/components/approval/__tests__/w4ApprovalFormManage.ui.test.tsx && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 1
open:
  - none
---

# PGR125-QMSAPPR — LOT 보류 해제 본문, 결재 양식 삭제 본문 고치기

이 계약의 커밋 명령: `git commit -m "PGR125-QMSAPPR: LOT 보류 해제에 row_version 과 오프셋 시각을 싣고, 결재 양식 삭제에 취소 사유 본문을 실음"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일 `src/components/qms/__tests__/qms_hold_release.ui.test.tsx` 를 아래 내용 그대로 만들고(한 글자도 바꾸지 마라), §3 의 두 줄을 기존 시험에 더한다. 그 뒤 `npx vitest run -c vitest.ui.config.mts src/components/qms/__tests__/qms_hold_release.ui.test.tsx src/components/approval/__tests__/w4ApprovalFormManage.ui.test.tsx` 를 포그라운드로 돌려 실패하는 시험 이름과 실패한 단언(expected/received)을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 새 파일 2개 모두 실패, 결재 양식 취소 시험 1개 실패(본문 없음).

```tsx
// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/v2/client', () => ({ v2Mutate: vi.fn(async () => ({})) }));
vi.mock('../useQmsData', () => ({
  useQmsData: () => ({
    inspections: [],
    ncrs: [],
    holds: [],
    loading: false,
    error: null,
    holdsError: false,
    fetchQmsData: vi.fn(),
  }),
}));

import { v2Mutate } from '@/lib/v2/client';
import { QmsHoldsTab } from '../tabs/QmsHoldsTab';
import { useQmsDashboard } from '../useQmsDashboard';

afterEach(() => {
  cleanup();
  vi.mocked(v2Mutate).mockClear();
});

describe('PGR125 LOT 보류 해제', () => {
  it('해제 버튼은 보류 행의 row_version 을 함께 넘긴다', () => {
    const onReleaseHold = vi.fn();
    render(
      <QmsHoldsTab
        holds={[{ id: 'hold-1', lot_id: 'LOT-001', hold_number: 'HLD-001', reason: '불량', released_at: null, row_version: '3' }]}
        onReleaseHold={onReleaseHold}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /격리 해제/i }));
    expect(onReleaseHold).toHaveBeenCalledWith('LOT-001', 'hold-1', '3');
  });

  it('해제 요청은 오프셋 있는 시각과 row_version 만 보낸다', async () => {
    const { result } = renderHook(() => useQmsDashboard({ onSpecSaved: vi.fn() }));
    await act(async () => {
      await result.current.handleReleaseHold('LOT-001', 'hold-1', '3');
    });
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(v2Mutate).mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect(url).toBe('/api/v2/r/quality-holds/hold-1');
    expect(init.method).toBe('PATCH');
    const body = JSON.parse(init.body);
    expect(body.row_version).toBe('3');
    expect(body.released_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
    expect(Object.keys(body).sort()).toEqual(['released_at', 'row_version']);
  });
});
```

### §2 고칠 줄 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base c7096abf 기준이다. 각 항목은 "파일:줄 의 찾을 줄 → 바꿀 줄" 이다.

1. src/components/qms/useQmsDashboard.ts:125 `  const handleReleaseHold = async (_lotId: string, holdId: string) => {` → `  const handleReleaseHold = async (_lotId: string, holdId: string, rowVersion: number | string | undefined) => {`
2. src/components/qms/useQmsDashboard.ts:130 `          released_at: new Date().toISOString().slice(0, 10),` → 아래 두 줄
```ts
          released_at: new Date().toISOString(),
          row_version: rowVersion,
```
3. src/components/qms/tabs/QmsHoldsTab.tsx:18 `  row_version?: number;` → `  row_version?: number | string;`
4. src/components/qms/tabs/QmsHoldsTab.tsx:36 `  onReleaseHold: (lotId: string, holdId: string) => void;` → `  onReleaseHold: (lotId: string, holdId: string, rowVersion: number | string | undefined) => void;`
5. src/components/qms/tabs/QmsHoldsTab.tsx:142 `                      onClick={() => onReleaseHold(lotId, holdId)}` → `                      onClick={() => onReleaseHold(lotId, holdId, h.row_version)}`
6. src/components/approval/ApprovalFormManage.tsx:90 `        },` (:87 `        headers: {` 를 닫는 줄)은 그대로 두고, 그 바로 아래(:91 `      });` 위)에 `        body: JSON.stringify({ reason: '결재 양식 삭제' }),` 한 줄을 넣는다.
7. src/components/approval/ApprovalFormManage.tsx:94 `      if (!res.ok) throw new Error(json.error || t('삭제 실패'));` → `      if (!res.ok) throw new Error(json.error?.message || t('삭제 실패'));`

### §3 기존 결재 양식 시험에 단언 두 줄 더하기 (이 한 곳만)
src/components/approval/__tests__/w4ApprovalFormManage.ui.test.tsx:139 `      );` (:136 `      expect(fetchMock).toHaveBeenCalledWith(` 를 닫는 줄)는 그대로 두고, 그 바로 아래(:140 `    });` 위)에 아래 두 줄을 넣는다. 이 파일의 다른 줄은 바꾸지 마라.
```ts
      const cancelCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/approval-definitions/def-custom-1/cancel'));
      expect(JSON.parse(String(cancelCall![1]?.body))).toEqual({ reason: '결재 양식 삭제' });
```

### §4 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add src/components/qms/useQmsDashboard.ts src/components/qms/tabs/QmsHoldsTab.tsx src/components/approval/ApprovalFormManage.tsx src/components/approval/__tests__/w4ApprovalFormManage.ui.test.tsx src/components/qms/__tests__/qms_hold_release.ui.test.tsx`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 새 시험 파일의 통과 수(2/2 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 파일, §2 의 일곱 곳, §3 의 두 줄, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 내용 바꾸기 금지 — §1 새 시험과 §3 의 두 줄 밖에서 기대값·단언(toBe·toEqual·toContain)을 고치거나 지우거나 skip 하지 마라. src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx:68~72 수정 금지. 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- row_version 을 1 로 하드코딩하거나 `?? 1` 기본값을 넣지 마라(행 값을 그대로 넘긴다 — 값이 없으면 서버가 400 으로 알린다). released_at 을 날짜만으로 되돌리지 마라.
- 서버 파일 수정 금지 — src/app/api/v2/r/[resource]/[id]/route.ts:101~105, src/app/api/v2/r/[resource]/[id]/cancel/route.ts:13~16, src/server/resources/domains/quality_finance_claims.ts:5~11 을 넓히지 마라.
- src/components/qms/useQmsDashboard.ts:139~150 handleDisposition 과 src/components/qms/QmsDashboardView.tsx:109 수정 금지(이 계약 범위 밖). ApprovalFormManage.tsx:82~84 의 확인창(confirm) 줄 수정 금지.
- 마이그레이션 추가 금지. --no-verify 금지. owns 밖 파일 수정 금지.
