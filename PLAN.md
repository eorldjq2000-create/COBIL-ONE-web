---
intent: "PGR131-SOAPPROVAL: 영업 결재 탭의 '판매주문 승인 대기' 목록이 운영에서 늘 비어 있다. 수주는 DRAFT 로 생성되고(src/server/resources/domains/sales_purchase_sales_orders.ts:48 initialStatus, 확정 경로 src/server/sales/order.ts:125 는 DRAFT 만 확정) 범용 취소도 DRAFT 만 허용하는데(같은 정의 :55 cancelStatuses), 화면 거름(src/components/sales/OrderApprovalsTab.tsx:123)은 PENDING·PENDING_PRICE_APPROVAL 만 고른다. 또 수주 자료 훅(src/hooks/sales/useSalesDashboardData.ts:31~32)이 목록에 없는 total_amount 를 읽어 모든 수주 금액이 0원으로 보인다(목록 열은 total_amount_krw, sales_purchase_sales_orders.ts:42)"
risk: medium
base: 96e28dcb
bundle: "묶을 진행 중 계약 없음 — 직전 PGR130 은 이미 커밋·검수 단계이고, 이 두 줄은 같은 결재 화면 한 흐름이라 함께 보낸다"
owns:
  - src/components/sales/OrderApprovalsTab.tsx
  - src/hooks/sales/useSalesDashboardData.ts
  - src/components/sales/__tests__/sales_order_approval.ui.test.tsx
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all). OrderApprovalsTab 을 렌더하는 곳은 src/components/sales/frames/SalesApprovalsFrame.tsx 하나, 시험은 src/lib/v2/__tests__/idem_b4.ui.test.tsx(inventoryOrders 의 PENDING 건 승인 멱등키, salesOrders 는 빈 배열)이고 수정 없이 통과해야 한다. useSalesDashboardData 는 src/hooks/useSalesDashboard.ts:35 만 쓰고 이를 보는 시험은 없다. OrderApprovalsTab.tsx:117 의 inventoryOrders 거름은 :123 과 글자가 같지만 고치지 않는다(발주 신청 자료는 비어 있고 이 계약 밖). 승인·반려는 이미 같은 서명이면 같은 Idempotency-Key 를 재사용한다(OrderApprovalsTab.tsx:53~61·:98~106). 확정 경로 본문 스키마는 src/server/sales/schema.ts:39~41 ConfirmSalesOrderSchema({memo} strict)라 지금 보내는 {memo} 그대로 맞다. 목록 열에 recipient_name·거래처 이름이 없어 거래처 칸이 비는 문제는 이 계약 밖(사장님 결정 목록)"
tests_checked:
  - "src/lib/v2/__tests__/idem_b4.ui.test.tsx 는 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts src/components/sales/__tests__/sales_order_approval.ui.test.tsx src/lib/v2/__tests__/idem_b4.ui.test.tsx && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 1
open:
  - none
---

# PGR131-SOAPPROVAL — 판매주문 승인 대기에 작성(DRAFT) 수주 보이기, 수주 금액을 total_amount_krw 로 읽기

이 계약의 커밋 명령: `git commit -m "PGR131-SOAPPROVAL: 판매주문 승인 대기에 DRAFT 수주를 넣고, 수주 자료 금액을 total_amount_krw 로 읽음"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일을 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 그 뒤 `npx vitest run -c vitest.ui.config.mts src/components/sales/__tests__/sales_order_approval.ui.test.tsx` 를 포그라운드로 돌려 실패하는 시험 이름과 실패한 단언을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 3개 모두 실패.

`src/components/sales/__tests__/sales_order_approval.ui.test.tsx`:
```tsx
// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k, formatCurrency: (n: number) => String(n) }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/v2/client', () => ({
  v2Fetch: vi.fn(async () => null),
  v2List: vi.fn(async () => ({ rows: [], limit: 100, offset: 0 })),
  v2Mutate: vi.fn(async () => ({})),
}));

import { v2List, v2Mutate } from '@/lib/v2/client';
import OrderApprovalsTab from '../OrderApprovalsTab';
import { useSalesDashboardData } from '@/hooks/sales/useSalesDashboardData';

afterEach(() => {
  cleanup();
  vi.mocked(v2Mutate).mockClear();
});

const draftOrder = { id: 'so-9', order_number: 'SO-9', client_name: '', total_amount: 150000, amount: 150000, status: 'DRAFT', created_at: '2026-11-20T00:00:00Z' };

function renderTab() {
  render(<OrderApprovalsTab inventoryOrders={[]} canApproveOrders={true} company_code="COMP_A" loadSalesOrders={vi.fn()} salesOrders={[draftOrder]} />);
}

describe('PGR131 판매주문 결재', () => {
  it('작성(DRAFT) 수주가 승인 대기에 보이고 승인하면 확정 경로를 부른다', async () => {
    renderTab();
    expect(screen.getByText('SO-9')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /승인/ }));
    await waitFor(() => expect(v2Mutate).toHaveBeenCalledTimes(1));
    expect(vi.mocked(v2Mutate).mock.calls[0][0]).toBe('/api/v2/sales-orders/so-9/confirm');
  });

  it('작성(DRAFT) 수주를 반려하면 범용 취소 경로를 부른다', async () => {
    renderTab();
    fireEvent.click(screen.getByRole('button', { name: /반려/ }));
    await waitFor(() => expect(v2Mutate).toHaveBeenCalledTimes(1));
    expect(vi.mocked(v2Mutate).mock.calls[0][0]).toBe('/api/v2/r/sales-orders/so-9/cancel');
  });

  it('수주 자료 금액은 목록의 total_amount_krw 를 읽는다', async () => {
    vi.mocked(v2List).mockResolvedValueOnce({ rows: [{ id: 'abcdef12-0000-0000-0000-000000000000', document_no: 'SO-1', total_amount_krw: '150000', status: 'DRAFT' }], limit: 100, offset: 0 } as never);
    const { result } = renderHook(() => useSalesDashboardData({}));
    await waitFor(() => expect(result.current.salesOrders).toHaveLength(1));
    expect(result.current.salesOrders[0].total_amount).toBe(150000);
    expect(result.current.salesOrders[0].amount).toBe(150000);
  });
});
```

### §2 고칠 줄 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base 기준이다. 각 항목은 "파일:줄 의 찾을 줄 → 바꿀 줄" 이다.

1. src/hooks/sales/useSalesDashboardData.ts:31 `        total_amount: Number(row.total_amount ?? 0),` → `        total_amount: Number(row.total_amount_krw ?? row.total_amount ?? 0),`
2. src/hooks/sales/useSalesDashboardData.ts:32 `        amount: Number(row.total_amount ?? 0),` → `        amount: Number(row.total_amount_krw ?? row.total_amount ?? 0),`
3. src/components/sales/OrderApprovalsTab.tsx:123 (`const pendingSalesOrders = salesOrders.filter(` 바로 다음 줄) `    (o) => o.status === "PENDING" || o.status === "PENDING_PRICE_APPROVAL"` → `    (o) => o.status === "DRAFT" || o.status === "PENDING" || o.status === "PENDING_PRICE_APPROVAL"`

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. 끝날 때까지 기다린다. exit 0 이면:
`git add src/components/sales/OrderApprovalsTab.tsx src/hooks/sales/useSalesDashboardData.ts src/components/sales/__tests__/sales_order_approval.ui.test.tsx`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 새 시험 통과 수(3/3 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 파일, §2 의 항목 1~3, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 내용 바꾸기 금지 — §1 새 시험과 src/lib/v2/__tests__/idem_b4.ui.test.tsx:1 의 기대값·단언(toBe·toBeTruthy·toHaveLength)을 고치거나 지우거나 skip 하지 마라. 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- src/components/sales/OrderApprovalsTab.tsx:117 의 inventoryOrders 거름 줄 수정 금지. 같은 파일 :50·:95 의 취소 경로와 :81 확정 경로 수정 금지.
- src/hooks/sales/useSalesDashboardData.ts:30 client_name 줄과 :34 status 기본값 줄 수정 금지.
- 서버 파일(src/server/resources/domains/sales_purchase_sales_orders.ts:1, src/server/sales/order.ts:1) 수정 금지. 마이그레이션 추가 금지. --no-verify 금지. owns 밖 파일 수정 금지.
