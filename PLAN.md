---
intent: "PGR128-SAMPLEFLOW: 샘플 상세의 상태 변경 버튼(출고 확정·회수·확인·반려)이 항상 400 이다. src/components/samples/SampleDetailModal.tsx:30~33 이 범용 PATCH 에 {status, memo} 를 보내는데, 범용 PATCH 본문은 updateSchema + row_version strict(src/app/api/v2/r/[resource]/[id]/route.ts:101~105)라 status 키를 거부하고 row_version 도 없다. 상태는 전이 경로(POST /api/v2/r/sample-requests/{id}/transition, 본문 {from,to})로 바꾸고, 결과 메모는 전이 응답 행의 row_version 으로 PATCH 한다. 또 등록은 DRAFT 로 시작하는데(src/server/resources/domains/sales_purchase_sales.ts:163~168 initialStatus DRAFT, 전이 DRAFT→REQUESTED→SHIPPED→CLOSED) 화면에 DRAFT 상태·요청 버튼이 없어 새 샘플이 영원히 출고로 못 간다. DRAFT 상태와 '샘플 요청' 버튼을 더한다"
risk: medium
base: b2e3f656
owns:
  - src/components/samples/SampleDetailModal.tsx
  - src/components/samples/SampleStatusBadge.tsx
  - src/lib/sales/samples/types.ts
  - src/lib/sales/samples/transitions.ts
  - src/components/samples/__tests__/sample_flow.ui.test.tsx
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all b2e3f656). 전이 경로 src/app/api/v2/r/[resource]/[id]/transition/route.ts 는 전이 뒤 행 전체(sql.ts RETURNING *, row_version 포함)를 돌려주고 v2Mutate(src/lib/v2/client.ts:134)는 그 본문을 그대로 반환하며 Idempotency-Key 를 자동으로 붙인다. SampleStatus(src/lib/sales/samples/types.ts:1)를 쓰는 곳은 page.tsx:7·19·32, SampleStatusBadge.tsx:5·8, SampleListTable.tsx:90, src/lib/sales/samples/costs.ts:55~62 이고 모두 비교·표시만 해서 DRAFT 를 더해도 타입 오류가 없다. 기존 시험 src/components/samples/sampleComponents.test.ts 와 src/app/api/sales/samples/route.test.ts 는 이 세 파일의 상태 변경 경로를 보지 않는다. 회수(SHIPPED→RETURNED)는 서버 전이에 없어 계속 거부된다(사장님 결정 목록 — 이 계약에서 버튼을 지우지 않는다). 결과(ACCEPTED·REJECTED)를 목록에서 읽어 보이는 매핑(page.tsx:28~35)은 이 계약 밖이다"
tests_checked:
  - "src/components/samples/sampleComponents.test.ts 는 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts src/components/samples/__tests__/sample_flow.ui.test.tsx && npx vitest run src/components/samples/sampleComponents.test.ts src/lib/sales/samples/transitions.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 2
prior_failure:
  - "1차(11-20 06:4x)는 §1·§2 항목 1~6 을 계약 그대로 작업 트리에 넣었으나(클로드가 diff 대조로 확인) tsc 가 src/lib/sales/samples/transitions.ts(19,14) TS2741 'DRAFT' 누락으로 실패했고, owns 밖이라 올바르게 멈췄다. 클로드 조사 누락이다. 이번에는 transitions.ts 를 owns 에 넣고 §2 항목 7 로 한 줄만 더한다. 작업 트리에 이미 있는 항목 1~6 과 §1 시험 파일은 다시 만들지 말고 git diff 로 있는지만 확인한다"
open:
  - none
---

# PGR128-SAMPLEFLOW — 샘플 상태 변경을 전이 경로로, 작성 상태 요청 버튼

이 계약의 커밋 명령: `git commit -m "PGR128-SAMPLEFLOW: 샘플 상태 변경을 범용 전이 경로로 보내고 결과 메모는 전이 응답 row_version 으로 저장, 작성 상태와 샘플 요청 버튼 추가"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일 `src/components/samples/__tests__/sample_flow.ui.test.tsx` 를 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 그 뒤 `npx vitest run -c vitest.ui.config.mts src/components/samples/__tests__/sample_flow.ui.test.tsx` 를 포그라운드로 돌려 실패하는 시험 이름과 실패한 단언(expected/received)을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: '출고 확정' 과 '전이 실패' 시험을 포함해 5개 중 4개 이상 실패.

```tsx
// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('@/lib/v2/client', () => ({ v2Mutate: vi.fn(async () => ({ row_version: '4' })) }));

import { v2Mutate } from '@/lib/v2/client';
import SampleDetailModal from '../SampleDetailModal';
import SampleStatusBadge from '../SampleStatusBadge';

const base = { id: 's-1', sample_no: 'SR-1', client_name: '거래처', items: [], request_date: '2026-11-20' };

function open(status: string) {
  const onStatusChanged = vi.fn();
  render(<SampleDetailModal sample={{ ...base, status } as any} isOpen onClose={vi.fn()} onStatusChanged={onStatusChanged} />);
  return onStatusChanged;
}

afterEach(() => {
  cleanup();
  vi.mocked(v2Mutate).mockClear();
});

describe('PGR128 샘플 상태 변경', () => {
  it('작성 상태는 샘플 요청 버튼으로 DRAFT→REQUESTED 전이를 보낸다', async () => {
    const changed = open('DRAFT');
    fireEvent.click(screen.getByRole('button', { name: '샘플 요청' }));
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    expect(v2Mutate).toHaveBeenCalledWith('/api/v2/r/sample-requests/s-1/transition', { method: 'POST', body: JSON.stringify({ from: 'DRAFT', to: 'REQUESTED' }) });
  });

  it('출고 확정은 REQUESTED→SHIPPED 전이 한 번만 보낸다', async () => {
    const changed = open('REQUESTED');
    fireEvent.click(screen.getByRole('button', { name: '출고 확정' }));
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    expect(v2Mutate).toHaveBeenCalledWith('/api/v2/r/sample-requests/s-1/transition', { method: 'POST', body: JSON.stringify({ from: 'REQUESTED', to: 'SHIPPED' }) });
  });

  it('확인은 SHIPPED→CLOSED 전이 뒤 전이 응답의 row_version 으로 결과 메모를 PATCH 한다', async () => {
    const changed = open('SHIPPED');
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(v2Mutate).toHaveBeenCalledTimes(2);
    expect(vi.mocked(v2Mutate).mock.calls[0]).toEqual(['/api/v2/r/sample-requests/s-1/transition', { method: 'POST', body: JSON.stringify({ from: 'SHIPPED', to: 'CLOSED' }) }]);
    expect(vi.mocked(v2Mutate).mock.calls[1]).toEqual(['/api/v2/r/sample-requests/s-1', { method: 'PATCH', body: JSON.stringify({ memo: 'Result: ACCEPTED', row_version: '4' }) }]);
  });

  it('전이가 실패하면 결과 메모를 보내지 않고 오류를 보인다', async () => {
    vi.mocked(v2Mutate).mockRejectedValueOnce(new Error('409'));
    const changed = open('SHIPPED');
    fireEvent.click(screen.getByRole('button', { name: '반려' }));
    expect(await screen.findByText('요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요')).toBeTruthy();
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    expect(vi.mocked(v2Mutate).mock.calls[0][0]).toBe('/api/v2/r/sample-requests/s-1/transition');
    expect(changed).not.toHaveBeenCalled();
  });

  it('작성 상태 뱃지는 작성으로 보인다', () => {
    render(<SampleStatusBadge status={'DRAFT' as any} />);
    expect(screen.getByText('작성')).toBeTruthy();
  });
});
```

### §2 고칠 줄 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base b2e3f656 기준이다. 각 항목은 "파일:줄 의 찾을 줄 → 바꿀 줄" 이다.

1. src/lib/sales/samples/types.ts:1 `export type SampleStatus = 'REQUESTED' | 'SHIPPED' | 'RETURNED' | 'CLOSED';` → `export type SampleStatus = 'DRAFT' | 'REQUESTED' | 'SHIPPED' | 'RETURNED' | 'CLOSED';`
2. src/components/samples/SampleStatusBadge.tsx:15 `  if (status === 'REQUESTED') {` 줄 바로 위에 아래 8줄(마지막은 빈 줄)을 넣는다:
```
  if (status === 'DRAFT') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-neutral-100 text-neutral-700 border border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700">
        {t('작성')}
      </span>
    );
  }

```
3. src/components/samples/SampleDetailModal.tsx:4 `import { X, Truck, Check, Ban, AlertCircle, RotateCcw } from 'lucide-react';` → `import { X, Truck, Check, Ban, AlertCircle, RotateCcw, Send } from 'lucide-react';`
4. src/components/samples/SampleDetailModal.tsx:26 `  const handleAction = async (toStatus: 'SHIPPED' | 'RETURNED' | 'CLOSED', result?: 'ACCEPTED' | 'REJECTED') => {` → `  const handleAction = async (toStatus: 'REQUESTED' | 'SHIPPED' | 'RETURNED' | 'CLOSED', result?: 'ACCEPTED' | 'REJECTED') => {`
5. src/components/samples/SampleDetailModal.tsx:30~33 의 네 줄(:30 `      await v2Mutate(`/api/v2/r/sample-requests/${sample.id}`, {` 부터 :33 `      });` 까지)을 아래 세 줄로 바꾼다:
```
      const path = `/api/v2/r/sample-requests/${sample.id}`;
      const row = await v2Mutate<{ row_version?: number | string }>(`${path}/transition`, { method: 'POST', body: JSON.stringify({ from: sample.status, to: toStatus }) });
      if (result) await v2Mutate(path, { method: 'PATCH', body: JSON.stringify({ memo: `Result: ${result}`, row_version: row.row_version }) });
```
6. src/components/samples/SampleDetailModal.tsx:132 `              {sample.status === 'REQUESTED' && (` 줄 바로 위에 아래 11줄을 넣는다:
```
              {sample.status === 'DRAFT' && (
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => handleAction('REQUESTED')}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg inline-flex items-center gap-1 font-medium"
                >
                  <Send className="w-3.5 h-3.5" />
                  {t('샘플 요청')}
                </button>
              )}
```
7. src/lib/sales/samples/transitions.ts:20 `  REQUESTED: ['SHIPPED', 'CLOSED'],` 줄 바로 위에 `  DRAFT: ['REQUESTED'],` 한 줄을 넣는다(이 파일의 다른 줄은 그대로). 이 표를 단언하는 src/lib/sales/samples/transitions.test.ts:44~47 은 DRAFT 를 보지 않아 수정 없이 통과해야 한다.

**2차 시작 방법**: 작업 트리에 §1 시험 파일과 §2 항목 1~6 이 이미 들어가 있다(1차 결과, 커밋 안 됨). `git diff --stat` 로 SampleDetailModal.tsx·SampleStatusBadge.tsx·types.ts 세 파일 변경과 `src/components/samples/__tests__/sample_flow.ui.test.tsx` 존재만 확인하고 다시 고치지 마라. 항목 7 만 넣고 §3 으로 간다. REPORT.md 는 "## 2차" 절을 덧붙여 쓴다.

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add src/components/samples/SampleDetailModal.tsx src/components/samples/SampleStatusBadge.tsx src/lib/sales/samples/types.ts src/lib/sales/samples/transitions.ts src/components/samples/__tests__/sample_flow.ui.test.tsx`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 새 시험 파일의 통과 수(5/5 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 파일, §2 의 항목 1~7, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 내용 바꾸기 금지 — §1 새 시험 밖에서 기대값·단언(toBe·toEqual·toContain)을 고치거나 지우거나 skip 하지 마라. src/components/samples/sampleComponents.test.ts:1 과 src/lib/sales/samples/transitions.test.ts:1 수정 금지. 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- row_version 을 1 로 하드코딩하거나 `?? 1`·`|| 1` 기본값을 넣지 마라. 결과 메모 PATCH 에 status 키를 넣지 마라.
- 회수 버튼(SampleDetailModal.tsx:143~153)과 확인·반려 버튼의 표시 조건(:154)을 지우거나 바꾸지 마라(회수 전이는 사장님 결정 대기).
- 서버 파일(src/server/resources/domains/sales_purchase_sales.ts:137~171, src/app/api/v2/r/[resource]/[id]/transition/route.ts:1) 수정 금지. src/app/[lang]/sales/samples/page.tsx:1 와 src/lib/sales/samples/costs.ts:1 수정 금지.
- 마이그레이션 추가 금지. --no-verify 금지. owns 밖 파일 수정 금지.
