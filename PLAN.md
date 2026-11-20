---
intent: "PGR133-LISTCOLS: 범용 v2 목록은 listColumns 와 id·status·row_version 만 돌려준다(src/server/resources/sql.ts:28~33). 화면이 읽는 열이 listColumns 에 없어 운영 화면에 거짓 값이 보인다 — 안전점검 결과가 전부 '양호', 품질 검사 행이 전부 '보관기간 경과 잠김', 결재 기안일·발주 작성일·반품일·수주 생성일이 전부 '오늘', 서비스 티켓이 전부 보증 외, 품질 클레임 주문번호가 지어낸 'PO-2026-001', EDI 시도 횟수 0회, 창고 이름 '[공통]'. 테이블에 이미 있는 열을 listColumns 에 더하고, 안전점검 화면이 jsonb result 를 바르게 읽게 한다"
risk: medium
base: 59384045
bundle: "열 추가 10곳과 그 열을 읽는 화면 3곳을 한 계약으로 묶음 — 같은 증상(목록 열 누락) 한 흐름"
owns:
  - src/server/resources/domains/groupware_service_ehs.ts
  - src/server/resources/domains/quality_finance_quality.ts
  - src/server/resources/domains/hr_approval_appr.ts
  - src/server/resources/domains/groupware_service_service.ts
  - src/server/resources/domains/sales_purchase_purchase_orders.ts
  - src/server/resources/domains/quality_finance_claims.ts
  - src/server/resources/domains/sales_purchase_sales_orders.ts
  - src/server/resources/domains/subscription_ai_portal_edi.ts
  - src/server/resources/domains/inventory_logistics_stock.ts
  - src/server/resources/domains/inventory_logistics_logistics.ts
  - src/components/ehs/mapInspectionRow.ts
  - src/components/ehs/mapInspectionRow.test.ts
  - tests/pg/pgr133_list_columns.test.ts
  - src/app/[lang]/ehs/page.tsx
  - src/hooks/useQualityClaims.ts
  - src/components/qms/tabs/QmsInspectionsTab.tsx
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(59384045). 열 실존: 공통 열 branch_id·created_at·updated_at 은 db/migrations/0001_init.sql:124~138 app._record_template(모든 업무 테이블이 like 로 상속), ehs_inspection.result jsonb not null(0001_init.sql:2697), approval_instance 는 공통 열 created_at 만 더한다(activated_at 은 approval_step_instance 의 열 0001_init.sql:2336 이라 approval_instance 에 없다), service_ticket.warranty_contract_id(0001_init.sql:2574), edi_document.attempt_count(0001_init.sql:3001), quality_claim.source_doc_id(0001_init.sql:1398), quality_inspection.defect_count·notes(0044_quality_inspection_execute.sql:5~6). 목록 열 상한 10개(tests/pg/pgr3_1_registry.test.ts:155, pgr3_2_registry.test.ts:144, pgr3_4_registry.test.ts:141, pgr3_6_registry.test.ts:63) — 바꾼 뒤 개수: ehs 6, 품질검사 9, 결재 5, 서비스 9, 발주 9, 클레임 10, 반품 5, 수주 8, EDI 8, 창고 5, 출하 8. 레지스트리 시험이 listColumns 열 실존과 숨김 열 배제를 검사한다(pgr3_1_registry.test.ts:131·154). 안전점검 저장 본문: src/components/ehs/InspectionModal.tsx:58 payloadResult = {title, inspection_type, target_area, checklist, result, action_required_note} 를 result jsonb 로 보낸다. 지금 화면 매핑(src/app/[lang]/ehs/page.tsx:73~81)은 i.result?.status 를 읽고 끝에 ...i 를 펼쳐서, result 를 목록에 넣기만 하면 계산한 값이 원본 객체로 덮여 배지(src/components/ehs/SafetyInspectionTab.tsx:28~36 getResultBadge 의 default)가 전부 '불합격'이 된다 — 그래서 매핑을 순수 함수로 빼고 ...i 를 맨 앞에 둔다. 클레임 목록은 8개라 source_doc_id·created_at 둘만 더한다(source_doc_type 은 넣지 않음, 상한 10). 화면 쪽 시험: src/app/[lang]/orders/quality-claims/__tests__/quality_claims.ui.test.tsx 는 'PO-2026-001' 을 단언하지 않으며 수정 없이 통과해야 한다. src/components/ehs/ehsComponents.test.ts 도 수정 없이 통과해야 한다"
tests_checked:
  - "src/app/[lang]/orders/quality-claims/__tests__/quality_claims.ui.test.tsx, src/app/[lang]/ehs/__tests__/ehs_dashboard.ui.test.tsx(점검 고정값 result 가 문자열 PASS), src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx, src/components/ehs/ehsComponents.test.ts, tests/pg 의 *registry* 시험 전부 — 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run src/components/ehs/mapInspectionRow.test.ts src/components/ehs/ehsComponents.test.ts && npx vitest run -c vitest.ui.config.mts quality_claims.ui ehs_dashboard.ui service_tickets.ui && npx vitest run -c vitest.pg.config.mts registry pgr133_list_columns && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 2
prior_failure:
  - "1차(레인 pgr133-cols)는 클로드 계약이 approval-instances listColumns 에 approval_instance 에 없는 activated_at 을 넣으라고 해 pg 레지스트리 시험(pgr3_7_registry ⓑ·ⓖ, pgr3_z_registry)이 42703 으로 실패했고 안티는 계약대로 멈췄다. 이번 계약은 그 열을 뺐다(결재는 created_at 하나). 나머지 항목은 1차와 같다. 1차 레인의 미커밋 변경은 이 폴더에 없다 — 처음부터 계약대로 한다"
open:
  - none
---

# PGR133-LISTCOLS — 화면이 읽는 열을 목록에 넣고, 안전점검 결과를 jsonb 에서 읽기

이 계약의 커밋 명령: `git commit -m "PGR133-LISTCOLS: 화면이 읽는 열을 v2 목록 listColumns 에 추가하고 안전점검 결과를 jsonb 에서 읽음"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
아래 두 새 파일을 내용 그대로 만든다(한 글자도 바꾸지 마라). 그 뒤 `npx vitest run src/components/ehs/mapInspectionRow.test.ts` 와 `npx vitest run -c vitest.pg.config.mts pgr133_list_columns` 를 포그라운드로 돌려 실패하는 시험 이름과 실패 이유를 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 첫 파일은 모듈이 없어 실패, 둘째 파일은 열 단언 실패.

`src/components/ehs/mapInspectionRow.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { mapInspectionRow } from './mapInspectionRow';

describe('PGR133 안전점검 행 매핑', () => {
  it('jsonb result 안의 판정·제목·구역·점검표·유형을 읽는다', () => {
    const row = mapInspectionRow({
      id: 'i-1', inspection_no: 'INSP-1', inspected_on: '2026-11-20', status: 'OPEN',
      result: { result: 'FAIL', title: '소화기 점검', target_area: '창고', inspection_type: 'SPECIAL', checklist: [{ item: '압력', checked: false }], action_required_note: '교체' },
    }, 'COMP_A');
    expect(row.result).toBe('FAIL');
    expect(row.title).toBe('소화기 점검');
    expect(row.target_area).toBe('창고');
    expect(row.inspection_type).toBe('SPECIAL');
    expect(row.checklist).toHaveLength(1);
    expect(row.action_required_note).toBe('교체');
    expect(row.inspection_date).toBe('2026-11-20');
    expect(row.company_code).toBe('COMP_A');
  });

  it('문자열 result 는 그대로 쓴다', () => {
    expect(mapInspectionRow({ id: 'i-2', result: 'ACTION_NEEDED' }, 'COMP_A').result).toBe('ACTION_NEEDED');
  });

  it('result 가 없으면 예전처럼 PASS·기본 제목을 쓴다', () => {
    const row = mapInspectionRow({ id: 'i-3', inspection_no: 'INSP-3' }, 'COMP_A');
    expect(row.result).toBe('PASS');
    expect(row.title).toBe('INSP-3');
    expect(row.checklist).toEqual([]);
  });
});
```

`tests/pg/pgr133_list_columns.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { getResource } from '../../src/server/resources';

const NEED: Record<string, string[]> = {
  'ehs-inspections': ['result'],
  'quality-inspections': ['created_at', 'defect_count', 'notes'],
  'approval-instances': ['created_at'],
  'service-tickets': ['warranty_contract_id', 'updated_at'],
  'purchase-orders': ['created_at', 'branch_id'],
  'quality-claims': ['source_doc_id', 'created_at'],
  'sales-returns': ['created_at'],
  'sales-orders': ['created_at'],
  'edi-documents': ['attempt_count'],
  'warehouses': ['branch_id'],
  'shipments': ['created_at'],
};

describe('PGR133 화면이 읽는 열이 목록에 있다', () => {
  for (const [name, cols] of Object.entries(NEED)) {
    it(name, () => {
      const def = getResource(name);
      expect(def, name).toBeTruthy();
      for (const c of cols) expect(def!.listColumns, `${name}.${c}`).toContain(c);
      expect(def!.listColumns.length, name).toBeLessThanOrEqual(10);
    });
  }
});
```

### §2 listColumns 에 열 더하기 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base 기준이다.

1. src/server/resources/domains/groupware_service_ehs.ts:131 (`ehs-inspections` 의 listColumns 안, `      'created_at',` 줄) 다음 줄에 `      'result',` 한 줄을 넣는다. 같은 파일의 다른 리소스 listColumns 는 건드리지 마라.
2. src/server/resources/domains/quality_finance_quality.ts:69 `    listColumns: ['document_no', 'quality_spec_id', 'source_type', 'source_id', 'lot_id', 'status'],` → `    listColumns: ['document_no', 'quality_spec_id', 'source_type', 'source_id', 'lot_id', 'status', 'created_at', 'defect_count', 'notes'],`
3. src/server/resources/domains/hr_approval_appr.ts:77 `  listColumns: ['definition_id', 'document_type', 'document_id', 'requester_id'],` → `  listColumns: ['definition_id', 'document_type', 'document_id', 'requester_id', 'created_at'],`
4. src/server/resources/domains/groupware_service_service.ts:83 (`service-tickets` 의 listColumns 안, `      'created_at',` 줄) 다음 줄에 `      'warranty_contract_id',` 와 `      'updated_at',` 두 줄을 이 순서로 넣는다.
5. src/server/resources/domains/sales_purchase_purchase_orders.ts:43 (`    'status',` 줄, 바로 다음 줄이 `  ],`) 다음 줄에 `    'created_at',` 와 `    'branch_id',` 두 줄을 이 순서로 넣는다.
6. src/server/resources/domains/quality_finance_claims.ts:79 `    listColumns: ['claim_no', 'claim_type', 'party_id', 'item_id', 'lot_id', 'defect_description', 'claimed_amount_krw', 'status'],` → `    listColumns: ['claim_no', 'claim_type', 'party_id', 'item_id', 'lot_id', 'defect_description', 'claimed_amount_krw', 'status', 'source_doc_id', 'created_at'],`
7. src/server/resources/domains/sales_purchase_sales_orders.ts:118 `  listColumns: ['document_no', 'sales_order_id', 'requested_on', 'status'],` → `  listColumns: ['document_no', 'sales_order_id', 'requested_on', 'status', 'created_at'],`
8. src/server/resources/domains/sales_purchase_sales_orders.ts:43 (`sales-orders` 의 listColumns 안 `    'status',` 줄, 바로 다음 줄이 `  ],`) 다음 줄에 `    'created_at',` 한 줄을 넣는다. (항목 7 과 같은 파일 — 항목 8 을 먼저 하면 항목 7 줄 번호가 1 늘어난다. 찾을 줄 글자로 찾아라.)
9. src/server/resources/domains/subscription_ai_portal_edi.ts:140 (`edi-documents` 의 listColumns 안 `      'created_at',` 줄) 다음 줄에 `      'attempt_count',` 한 줄을 넣는다.
10. src/server/resources/domains/inventory_logistics_stock.ts:76 `    listColumns: ['code', 'name', 'warehouse_type', 'status'],` → `    listColumns: ['code', 'name', 'warehouse_type', 'status', 'branch_id'],`
11. src/server/resources/domains/inventory_logistics_logistics.ts:97 (`shipments` 의 listColumns 안 `      'status',` 줄, 바로 다음 줄이 `    ],`) 다음 줄에 `      'created_at',` 한 줄을 넣는다.

### §3 화면 고치기
1. 새 파일 `src/components/ehs/mapInspectionRow.ts` 를 아래 내용 그대로 만든다.
```ts
// PGR133: 안전점검 목록 행 → 화면 항목. 저장 본문(InspectionModal.tsx payloadResult)은 result jsonb 안에 판정·제목·구역·점검표를 둔다.
export function mapInspectionRow(i: any, companyId: string) {
  const r = i.result && typeof i.result === 'object' ? i.result : {};
  return {
    ...i,
    id: i.id || i.inspection_no || crypto.randomUUID(),
    company_code: i.company_id || i.company_code || companyId,
    branch_uid: i.tax_unit_id || i.branch_uid || '',
    title: r.title || i.title || i.inspection_no || '안전점검',
    inspection_date: i.inspected_on || i.inspection_date || i.created_at || '',
    inspection_type: r.inspection_type || i.inspection_type || 'REGULAR',
    target_area: r.target_area || i.target_area || (i.equipment_id ? `설비 ${i.equipment_id}` : '전 구역'),
    inspector_id: i.inspector_id || '',
    inspector_name: i.inspector_name || '점검자',
    checklist: Array.isArray(r.checklist) ? r.checklist : Array.isArray(i.checklist) ? i.checklist : [],
    result: typeof i.result === 'string' ? i.result : r.result || r.status || 'PASS',
    action_required_note: r.action_required_note || i.action_required_note || '',
    status: i.status || 'OPEN',
  };
}
```
2. src/app/[lang]/ehs/page.tsx:12 (`import EducationLinkTab from '@/components/ehs/EducationLinkTab';`) 다음 줄에 `import { mapInspectionRow } from '@/components/ehs/mapInspectionRow';` 한 줄을 넣는다.
3. src/app/[lang]/ehs/page.tsx:73~81 (`      const mappedInspections: SafetyInspectionItem[] = toArr(iRes).map((i: any) => ({` 부터 그 블록을 닫는 `      }));` 까지 9줄)을 아래 한 줄로 바꾼다.
`      const mappedInspections: SafetyInspectionItem[] = toArr(iRes).map((i: any) => mapInspectionRow(i, companyId));`
(주의: §3-2 로 한 줄 늘어나 실제로는 74~82 줄이다. 찾을 줄 글자로 찾아라. 그 위 mappedRisks 블록과 아래 mappedIncidents 블록은 건드리지 마라. `companyId` 는 기존 블록이 쓰던 그 변수다.)
4. src/hooks/useQualityClaims.ts:44 `        order_number: r.source_doc_id || r.source_doc_type || "PO-2026-001",` → `        order_number: r.source_doc_id || r.source_doc_type || "-",`
5. src/components/qms/tabs/QmsInspectionsTab.tsx:122 `                    {i.inspection_number}` → `                    {i.inspection_number || i.document_no}`

### §4 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. 끝날 때까지 기다린다(pg 시험이 몇 분 걸린다). exit 0 이면:
`git add src/server/resources/domains/groupware_service_ehs.ts src/server/resources/domains/quality_finance_quality.ts src/server/resources/domains/hr_approval_appr.ts src/server/resources/domains/groupware_service_service.ts src/server/resources/domains/sales_purchase_purchase_orders.ts src/server/resources/domains/quality_finance_claims.ts src/server/resources/domains/sales_purchase_sales_orders.ts src/server/resources/domains/subscription_ai_portal_edi.ts src/server/resources/domains/inventory_logistics_stock.ts src/server/resources/domains/inventory_logistics_logistics.ts src/components/ehs/mapInspectionRow.ts src/components/ehs/mapInspectionRow.test.ts tests/pg/pgr133_list_columns.test.ts "src/app/[lang]/ehs/page.tsx" src/hooks/useQualityClaims.ts src/components/qms/tabs/QmsInspectionsTab.tsx`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 30줄과 새 시험 통과 수(mapInspectionRow 3/3, pgr133_list_columns 11/11 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 2개, §2 항목 1~11, §3 항목 1~5, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 내용 바꾸기 금지 — §1 새 시험과 tests/pg/pgr3_1_registry.test.ts:155 등 레지스트리 시험의 기대값·단언(toBe·toContain·toBeLessThanOrEqual·toEqual)을 고치거나 지우거나 skip 하지 마라. 목록 열 상한 10 을 올리지 마라. 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- §2 에 적지 않은 열(source_doc_type, 민감 열, hiddenColumns 에 있는 열)을 listColumns 에 넣지 마라. hiddenColumns 수정 금지(src/server/resources/domains/hr_approval_appr.ts:71 포함).
- src/server/resources/sql.ts:1 수정 금지. 마이그레이션 추가 금지. src/components/ehs/InspectionModal.tsx:58 저장 본문 수정 금지. src/components/ehs/SafetyInspectionTab.tsx:28 배지 함수 수정 금지.
- src/app/[lang]/ehs/page.tsx:61 mappedRisks 블록과 :83 mappedIncidents 블록 수정 금지.
- --no-verify 금지. owns 밖 파일 수정 금지.
