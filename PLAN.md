---
intent: "PGR132-VATROWS: 부가세 화면과 거래처 미수 원장이 범용 목록에 없는 필드를 읽어 틀리게 보인다. ① 부가세(src/app/[lang]/finance/vat/components/VatContent.tsx:77~87)는 목록에 없는 vat_direction 으로 매출·매입을 갈라 전부 '매입'이 되고, 부가세 장부(src/components/finance/vat/vatLedgerRows.ts:86 inv.date, :113 app_no)가 읽는 date·app_no 를 채우지 않아 장부에서 모든 계산서가 빠진다(날짜 없음 → :87 continue). 목록 열은 src/server/resources/domains/quality_finance_tax.ts:26 에 vat_direction·counterparty_company_name 이 없다(열 자체는 db/migrations/0010_vat.sql:3, 0001_init.sql:1573 에 있고 새 계산서는 src/server/finance/w4/taxInvoice.ts:102 가 vat_direction 을 늘 채운다). ② 거래처 미수 원장(src/components/sales/collections/ClientReceivablesAccordion.tsx:27~35)이 목록에 없는 total_amount·created_at 을 읽어 금액 0원·날짜 조회 시각이 된다(목록 열은 total_amount_krw·order_date, src/server/resources/domains/sales_purchase_sales_orders.ts:36~44)"
risk: medium
base: d5dbb91a
owns:
  - src/server/resources/domains/quality_finance_tax.ts
  - src/app/[lang]/finance/vat/components/VatContent.tsx
  - src/components/finance/vat/mapTaxInvoiceRow.ts
  - src/components/finance/vat/mapTaxInvoiceRow.test.ts
  - src/components/sales/collections/ClientReceivablesAccordion.tsx
  - src/components/sales/collections/receivableEntries.ts
  - src/components/sales/collections/receivableEntries.test.ts
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all). VatContent 는 src/app/[lang]/finance/vat 페이지 하나가 쓰고 이를 렌더하는 시험은 없다. TaxInvoice 형은 src/hooks/tax-finance/types.ts:1~20(date·type·client·supply_amount·tax_amount·status·app_no 필수, 나머지 키 허용). 부가세 장부 시험은 src/components/finance/vat/vatLedgerRows.test.ts 이고 수정 없이 통과해야 한다. ClientReceivablesAccordion 을 렌더하는 시험은 없다. tax-invoices 목록 응답을 보는 PG 시험 tests/pg/pgr3_5_flow.test.ts:170~172 는 legal_snapshot 숨김만 단언한다(열 추가로 깨지지 않음, hiddenColumns 는 quality_finance_tax.ts:25). vat_direction 이 NULL 인 옛 행은 '미분류'로 보이고 장부에서는 지금처럼 매입 칸으로 간다(vatLedgerRows.ts:91·:119~123) — 장부 규칙 변경은 이 계약 밖. 서버 부가세 신고 계산(src/server/engines/vat/*)은 이 화면과 무관하고 건드리지 않는다"
tests_checked:
  - "src/components/finance/vat/vatLedgerRows.test.ts 는 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run src/components/finance/vat/mapTaxInvoiceRow.test.ts src/components/sales/collections/receivableEntries.test.ts src/components/finance/vat/vatLedgerRows.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 1
open:
  - none
---

# PGR132-VATROWS — 부가세 목록 행 변환(구분·거래처·날짜·승인번호), 미수 원장 금액·날짜

이 계약의 커밋 명령: `git commit -m "PGR132-VATROWS: 세금계산서 목록에 vat_direction·거래처명을 싣고 부가세 화면 행 변환을 함수로 분리, 미수 원장 금액·날짜를 total_amount_krw·order_date 로 읽음"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 시험 두 파일을 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 그 뒤 `npx vitest run src/components/finance/vat/mapTaxInvoiceRow.test.ts src/components/sales/collections/receivableEntries.test.ts` 를 포그라운드로 돌려 실패 출력(모듈을 찾지 못함 기대)을 REPORT.md 의 "## 고치기 전" 절에 적는다.

`src/components/finance/vat/mapTaxInvoiceRow.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { mapTaxInvoiceRow } from './mapTaxInvoiceRow';
import { buildVatLedger } from './vatLedgerRows';

const sales = { id: 'ti-1', document_no: 'TI-1', supplier_party_id: 'p-me', customer_party_id: 'p-c', issue_date: '2026-10-15', supply_amount_krw: '100000', tax_amount_krw: '10000', status: 'ISSUED', approval_no: 'A-1', vat_direction: 'SALES', counterparty_company_name: '가나상사' };

describe('PGR132 세금계산서 목록 행 변환', () => {
  it('매출 행은 구분·거래처·합계·날짜·승인번호를 채운다', () => {
    const row = mapTaxInvoiceRow(sales);
    expect(row.type).toBe('매출');
    expect(row.client).toBe('가나상사');
    expect(row.supply_amount).toBe(100000);
    expect(row.tax_amount).toBe(10000);
    expect(row.total_amount).toBe(110000);
    expect(row.date).toBe('2026-10-15');
    expect(row.app_no).toBe('A-1');
  });

  it('매입·미분류를 구분한다', () => {
    expect(mapTaxInvoiceRow({ ...sales, vat_direction: 'PURCHASE' }).type).toBe('매입');
    expect(mapTaxInvoiceRow({ ...sales, vat_direction: null }).type).toBe('미분류');
  });

  it('변환한 행이 부가세 장부의 매출·매입 칸에 들어간다', () => {
    const purchase = { ...sales, id: 'ti-2', vat_direction: 'PURCHASE', supply_amount_krw: '30000', tax_amount_krw: '3000' };
    const ledger = buildVatLedger([mapTaxInvoiceRow(sales), mapTaxInvoiceRow(purchase)], { from: '2026-10-01', to: '2026-12-31' });
    expect(ledger.sales.rows).toHaveLength(1);
    expect(ledger.purchases.rows).toHaveLength(1);
    expect(ledger.overallTotals.netVatPayable).toBe(7000);
  });
});
```

`src/components/sales/collections/receivableEntries.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { toReceivableEntries } from './receivableEntries';

describe('PGR132 거래처 미수 원장 항목', () => {
  it('수주 목록 행의 total_amount_krw·order_date·document_no 를 읽는다', () => {
    const [entry] = toReceivableEntries([{ id: 'so-1', document_no: 'SO-1', order_date: '2026-11-02', total_amount_krw: '250000', status: 'APPROVED' }]);
    expect(entry).toEqual({ occurred_at: '2026-11-02', type: 'SALE', amount: 250000, ref_type: 'SALES_ORDER', ref_id: 'SO-1', balance: 250000 });
  });

  it('문서번호가 없으면 id 를 참조로 쓴다', () => {
    const [entry] = toReceivableEntries([{ id: 'so-2', order_date: '2026-11-03', total_amount_krw: '0' }]);
    expect(entry.ref_id).toBe('so-2');
    expect(entry.amount).toBe(0);
  });
});
```

### §2 새 파일 두 개 (아래 내용 그대로)

`src/components/finance/vat/mapTaxInvoiceRow.ts`:
```ts
import type { TaxInvoice } from '@/hooks/tax-finance/types';

const DIRECTION_LABEL: Record<string, string> = { SALES: '매출', PURCHASE: '매입' };

// 범용 목록 /api/v2/r/tax-invoices 행(listColumns, src/server/resources/domains/quality_finance_tax.ts)을
// 부가세 화면·장부(vatLedgerRows.ts) 입력형으로 바꾼다. vat_direction 이 없는 옛 행은 '미분류'.
export function mapTaxInvoiceRow(r: Record<string, any>): TaxInvoice {
  const supply = Number(r.supply_amount_krw ?? 0);
  const tax = Number(r.tax_amount_krw ?? 0);
  return {
    ...r,
    id: String(r.id),
    type: DIRECTION_LABEL[String(r.vat_direction)] ?? '미분류',
    client: String(r.counterparty_company_name || ''),
    supply_amount: supply,
    tax_amount: tax,
    total_amount: supply + tax,
    date: String(r.issue_date || ''),
    created_at: String(r.issue_date || ''),
    app_no: String(r.approval_no || ''),
    status: String(r.status || ''),
  };
}
```

`src/components/sales/collections/receivableEntries.ts`:
```ts
// 범용 목록 /api/v2/r/sales-orders 행(listColumns: document_no·order_date·total_amount_krw,
// src/server/resources/domains/sales_purchase_sales_orders.ts)을 거래처 미수 원장 항목으로 바꾼다.
export function toReceivableEntries(rows: Array<Record<string, any>>) {
  return rows.map((r) => {
    const amount = Number(r.total_amount_krw ?? 0);
    return {
      occurred_at: String(r.order_date || ''),
      type: 'SALE' as const,
      amount,
      ref_type: 'SALES_ORDER',
      ref_id: String(r.document_no || r.id),
      balance: amount,
    };
  });
}
```

### §3 고칠 줄 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base 기준이다.

1. src/server/resources/domains/quality_finance_tax.ts:26 `    listColumns: ['document_no', 'supplier_party_id', 'customer_party_id', 'issue_date', 'supply_amount_krw', 'tax_amount_krw', 'status', 'approval_no'],` → `    listColumns: ['document_no', 'supplier_party_id', 'customer_party_id', 'issue_date', 'supply_amount_krw', 'tax_amount_krw', 'status', 'approval_no', 'vat_direction', 'counterparty_company_name'],`
2. src/app/[lang]/finance/vat/components/VatContent.tsx:12 `import { getDefaultQuarterRange, buildVatLedger } from '@/components/finance/vat/vatLedgerRows';` 바로 아래에 한 줄 추가: `import { mapTaxInvoiceRow } from '@/components/finance/vat/mapTaxInvoiceRow';`
3. src/app/[lang]/finance/vat/components/VatContent.tsx:77~87 의 열한 줄(:77 `          setTaxInvoices(data.rows.map((r: any) => ({` 부터 :87 `          } as TaxInvoice)));` 까지)을 한 줄로 바꾼다: `          setTaxInvoices(data.rows.map(mapTaxInvoiceRow));`
4. src/components/sales/collections/ClientReceivablesAccordion.tsx:9 `import { v2Fetch } from "@/lib/v2/client";` 바로 아래에 한 줄 추가: `import { toReceivableEntries } from "./receivableEntries";`
5. src/components/sales/collections/ClientReceivablesAccordion.tsx:27~35 의 아홉 줄(:27 `      const rows = res?.rows || [];` 부터 :35 `      })) as LedgerEntry[];` 까지)을 한 줄로 바꾼다: `      return toReceivableEntries(res?.rows || []) as LedgerEntry[];`

항목 3 뒤 VatContent.tsx 에서 `TaxInvoice` 가 :29 의 useState 형으로 여전히 쓰이므로 :10 import 는 지우지 마라.

### §4 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. 끝날 때까지 기다린다. exit 0 이면:
`git add src/server/resources/domains/quality_finance_tax.ts "src/app/[lang]/finance/vat/components/VatContent.tsx" src/components/finance/vat/mapTaxInvoiceRow.ts src/components/finance/vat/mapTaxInvoiceRow.test.ts src/components/sales/collections/ClientReceivablesAccordion.tsx src/components/sales/collections/receivableEntries.ts src/components/sales/collections/receivableEntries.test.ts`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 새 시험 통과 수(5/5 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 두 파일, §2 새 파일 두 개, §3 항목 1~5, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 내용 바꾸기 금지 — §1 새 시험과 src/components/finance/vat/vatLedgerRows.test.ts:1 의 기대값·단언(toBe·toEqual·toHaveLength)을 고치거나 지우거나 skip 하지 마라. 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- src/components/finance/vat/vatLedgerRows.ts:1 수정 금지(장부 규칙은 이 계약 밖). src/hooks/tax-finance/types.ts:1 수정 금지.
- src/server/resources/domains/quality_finance_tax.ts 는 :26 한 줄만 바꾼다 — :25 hiddenColumns·:27 filters·:31 transitions 수정 금지. src/server/engines/vat/run.ts:1 등 서버 부가세 엔진 수정 금지.
- VatContent.tsx 의 :71 apiFetch 호출·헤더 수정 금지. ClientReceivablesAccordion.tsx:26 v2Fetch 호출 줄 수정 금지.
- 마이그레이션 추가 금지. --no-verify 금지. owns 밖 파일 수정 금지.
