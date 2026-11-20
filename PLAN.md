---
intent: "PGR135-POPRICE: 발주서 작성 화면에서 품목을 고르면 공급사 계약단가를 자동으로 넣어야 하는데, src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts:95 가 price-lists 를 그 리소스에 없는 item_id 필터로 불러 늘 400(FILTER_NOT_ALLOWED, src/app/api/v2/r/[resource]/route.ts:42~56)이고 오류를 조용히 버려 계약단가가 한 번도 들어가지 않는다. 품목·거래처별 단가는 price_rule 테이블(price-rules 리소스)에 있고 통화는 소속 price_list 에 있으므로, price-rules(품목 필터)와 ACTIVE 단가표를 읽어 계약 비교 입력으로 바꾼다"
risk: medium
base: dc2a0a3a
bundle: "발주 계약단가 한 흐름(읽기 경로 + 변환 함수 + 시험) — 묶을 진행 중 계약 없음, 거래처 단가표 화면은 쓰기 경로까지 재설계가 필요해 이 계약 밖"
owns:
  - src/lib/scm/priceRuleContracts.ts
  - src/lib/scm/priceRuleContracts.test.ts
  - src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts
  - tests/e2e/w4/purchase_order_form.spec.ts
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(dc2a0a3a). price-rules 정의 src/server/resources/domains/master2_item.ts:110~127 — listColumns 에 price_list_id·item_id·party_id·min_quantity·unit_price·valid_from·valid_to·created_at, filters ['price_list_id','item_id','valid_from']. price-lists 정의 같은 파일 :97~108 — listColumns 에 code·name·currency_code·status·valid_from·valid_to·created_at, filters ['code','status','valid_from'], 상태 DRAFT→ACTIVE→EXPIRED. 테이블 db/migrations/0001_init.sql:379~389(price_rule.party_id 는 null 가능 — null 이면 공통 규칙, price_list_id not null, valid_from date not null, valid_to date null 가능). DB 드라이버는 pg(src/server/db/pool.ts:1)이고 DATE 타입 파서 설정이 저장소에 없다(grep setTypeParser 0건) — date 열은 JSON 에서 '2026-01-01T00:00:00.000Z' 같은 ISO 문자열로 오므로 앞 10자로 자른다. 비교 함수 src/lib/scm/priceMasterEngine.ts:85~97 findContractPrice(contracts, vendorId, itemId, dateStr) 는 vendor_id·item_id 일치, isContractValid(:15~23: is_active, valid_from 이 dateStr 보다 뒤면 무효, valid_to 가 dateStr 보다 앞이면 무효, contract_unit_price 가 0 보다 커야 함), 통화 KRW 또는 빈 값만 고른다. 입력 타입 src/types/priceMaster.ts:6~19 VendorItemPriceContract. 이 훅의 시험 src/lib/v2/__tests__/idem_b3.ui.test.tsx 는 handleSelectPredefinedItem 을 부르지 않으며 수정 없이 통과해야 한다. src/lib/scm/priceMasterEngine.test.ts·priceMasterEngine.contract.test.ts 도 수정 없이 통과해야 한다. e2e tests/e2e/w4/purchase_order_form.spec.ts:44~47 은 price-lists 만 모의하므로 price-rules 모의를 더한다(e2e 는 이 계약 verify 에 넣지 않음 — 서버가 필요)"
tests_checked:
  - "src/lib/v2/__tests__/idem_b3.ui.test.tsx, src/lib/scm/priceMasterEngine.test.ts, src/lib/scm/priceMasterEngine.contract.test.ts — 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run src/lib/scm/priceRuleContracts.test.ts src/lib/scm/priceMasterEngine.test.ts src/lib/scm/priceMasterEngine.contract.test.ts && npx vitest run -c vitest.ui.config.mts idem_b3.ui && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 1
open:
  - none
---

# PGR135-POPRICE — 발주 계약단가를 price-rules 에서 읽기

이 계약의 커밋 명령: `git commit -m "PGR135-POPRICE: 발주 계약단가를 price-rules 와 ACTIVE 단가표 통화로 읽음"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일을 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 그 뒤 `npx vitest run src/lib/scm/priceRuleContracts.test.ts` 를 포그라운드로 돌려 실패 이유를 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 모듈이 없어 실패.

`src/lib/scm/priceRuleContracts.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { toVendorContracts } from './priceRuleContracts';
import { findContractPrice } from './priceMasterEngine';

const lists = [
  { id: 'pl-krw', code: 'P1', currency_code: 'KRW', status: 'ACTIVE' },
  { id: 'pl-usd', code: 'P2', currency_code: 'USD', status: 'ACTIVE' },
  { id: 'pl-draft', code: 'P3', currency_code: 'KRW', status: 'DRAFT' },
];

describe('PGR135 price-rules → 발주 계약단가', () => {
  it('거래처 지정 규칙을 계약으로 바꾸고 단가·최소수량·기간·통화를 옮긴다', () => {
    const out = toVendorContracts([
      { id: 'r-1', price_list_id: 'pl-krw', item_id: 'it-1', party_id: 'sup-1', min_quantity: '10.000000', unit_price: '1250.0000', valid_from: '2026-01-01T00:00:00.000Z', valid_to: null },
    ], lists);
    expect(out).toHaveLength(1);
    expect(out[0].vendor_id).toBe('sup-1');
    expect(out[0].item_id).toBe('it-1');
    expect(out[0].contract_unit_price).toBe(1250);
    expect(out[0].moq).toBe(10);
    expect(out[0].currency).toBe('KRW');
    expect(out[0].valid_from).toBe('2026-01-01');
    expect(out[0].valid_to).toBe('');
    expect(out[0].is_active).toBe(true);
  });

  it('공통 규칙(party_id 없음)·ACTIVE 가 아닌 단가표·모르는 단가표의 규칙은 뺀다', () => {
    const out = toVendorContracts([
      { id: 'r-2', price_list_id: 'pl-krw', item_id: 'it-1', party_id: null, min_quantity: '0', unit_price: '900', valid_from: '2026-01-01', valid_to: null },
      { id: 'r-3', price_list_id: 'pl-draft', item_id: 'it-1', party_id: 'sup-1', min_quantity: '0', unit_price: '800', valid_from: '2026-01-01', valid_to: null },
      { id: 'r-4', price_list_id: 'pl-unknown', item_id: 'it-1', party_id: 'sup-1', min_quantity: '0', unit_price: '700', valid_from: '2026-01-01', valid_to: null },
    ], lists);
    expect(out).toEqual([]);
  });

  it('비교 함수는 KRW 규칙만 고르고 USD 규칙 단가를 원화로 넣지 않는다', () => {
    const contracts = toVendorContracts([
      { id: 'r-5', price_list_id: 'pl-usd', item_id: 'it-1', party_id: 'sup-1', min_quantity: '0', unit_price: '3', valid_from: '2026-01-01', valid_to: null },
      { id: 'r-6', price_list_id: 'pl-krw', item_id: 'it-1', party_id: 'sup-1', min_quantity: '0', unit_price: '4100', valid_from: '2026-01-01', valid_to: null },
    ], lists);
    const best = findContractPrice(contracts, 'sup-1', 'it-1', '2026-11-20');
    expect(best?.contract_unit_price).toBe(4100);
    expect(findContractPrice(contracts, 'sup-2', 'it-1', '2026-11-20')).toBeNull();
  });

  it('DB 날짜가 ISO 시각 문자열로 와도 계약 시작일·종료일 당일은 유효하다', () => {
    const contracts = toVendorContracts([
      { id: 'r-7', price_list_id: 'pl-krw', item_id: 'it-1', party_id: 'sup-1', min_quantity: '0', unit_price: '5000', valid_from: '2026-11-20T00:00:00.000Z', valid_to: '2026-11-30T00:00:00.000Z' },
    ], lists);
    expect(findContractPrice(contracts, 'sup-1', 'it-1', '2026-11-20')?.contract_unit_price).toBe(5000);
    expect(findContractPrice(contracts, 'sup-1', 'it-1', '2026-11-30')?.contract_unit_price).toBe(5000);
    expect(findContractPrice(contracts, 'sup-1', 'it-1', '2026-12-01')).toBeNull();
  });
});
```

### §2 새 변환 함수
새 파일 `src/lib/scm/priceRuleContracts.ts` 를 아래 내용 그대로 만든다.
```ts
import type { VendorItemPriceContract } from '@/types/priceMaster';

// PGR135: price-rules 목록 행 → 발주 계약단가 비교 입력. 거래처 지정 규칙(party_id 있음)만 계약으로 보고,
// 통화는 소속 단가표(ACTIVE 만)의 currency_code 를 쓴다. 소속 단가표를 모르면 통화를 알 수 없어 뺀다.
// pg 는 date 열을 ISO 시각 문자열로 내보내므로 앞 10자(YYYY-MM-DD)만 쓴다.
// ponytail: 서버 시간대가 UTC 라는 전제(Vercel·Cloudflare). 서버를 KST 로 돌리면 pool 에 DATE 타입 파서를 둔다.
const day = (v: unknown): string => (v ? String(v).slice(0, 10) : '');

export function toVendorContracts(rules: any[], lists: any[]): VendorItemPriceContract[] {
  const currencyByList = new Map<string, string>();
  for (const l of lists || []) if (l && l.status === 'ACTIVE' && l.id) currencyByList.set(l.id, l.currency_code);
  return (rules || [])
    .filter((r) => r && r.party_id && currencyByList.has(r.price_list_id))
    .map((r) => ({
      id: r.id,
      item_id: r.item_id,
      item_name: '',
      vendor_id: r.party_id,
      vendor_name: '',
      contract_unit_price: Number(r.unit_price) || 0,
      currency: currencyByList.get(r.price_list_id) as VendorItemPriceContract['currency'],
      moq: Number(r.min_quantity) || 0,
      lead_time_days: 0,
      valid_from: day(r.valid_from),
      valid_to: day(r.valid_to),
      is_active: true,
    }));
}
```

### §3 훅 고치기 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base 기준이다.

1. src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts:11 (`import { findContractPrice } from "@/lib/scm/priceMasterEngine";`) 다음 줄에 `import { toVendorContracts } from "@/lib/scm/priceRuleContracts";` 한 줄을 넣는다.
2. 같은 파일의 아래 블록(base 기준 :94~110, `    if (selectedSupplierId && item.item_id) {` 부터 그 블록을 닫는 `    }` 까지)을

```ts
    if (selectedSupplierId && item.item_id) {
      apiFetch("/api/v2/r/price-lists?item_id=" + encodeURIComponent(item.item_id))
        .then(async (res) => {
          if (!res.ok) return;
          const data = await res.json();
          const contract = findContractPrice(data?.rows || data?.contracts || [], selectedSupplierId, item.item_id);
          if (contract) {
            setItems((prev) => {
              const target = prev[index];
              if (!target || target.item_name !== item.item_name) return prev;
              const next = [...prev];
              next[index] = { ...target, unit_price: contract.contract_unit_price };
              return next;
            });
          }
        }).catch(() => {});
    }
```

아래로 바꾼다.

```ts
    if (selectedSupplierId && item.item_id) {
      Promise.all([
        apiFetch("/api/v2/r/price-rules?item_id=" + encodeURIComponent(item.item_id) + "&limit=200").then((res) => (res.ok ? res.json() : null)),
        apiFetch("/api/v2/r/price-lists?status=ACTIVE&limit=200").then((res) => (res.ok ? res.json() : null)),
      ])
        .then(([rules, lists]) => {
          const contract = findContractPrice(toVendorContracts(rules?.rows || [], lists?.rows || []), selectedSupplierId, item.item_id);
          if (contract) {
            setItems((prev) => {
              const target = prev[index];
              if (!target || target.item_name !== item.item_name) return prev;
              const next = [...prev];
              next[index] = { ...target, unit_price: contract.contract_unit_price };
              return next;
            });
          }
        }).catch(() => {});
    }
```

### §4 e2e 모의 더하기
tests/e2e/w4/purchase_order_form.spec.ts:47 (`price-lists*` 모의 블록을 닫는 `  });` 줄) 다음 줄에 아래 네 줄을 그대로 넣는다. 기존 price-lists 모의는 지우지 마라.
```ts
  await page.route('**/api/v2/r/price-rules*', async (r) => {
    if (!await guard(r, 'GET')) return;
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: [] }) });
  });
```

### §5 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. 끝날 때까지 기다린다. exit 0 이면:
`git add src/lib/scm/priceRuleContracts.ts src/lib/scm/priceRuleContracts.test.ts src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts tests/e2e/w4/purchase_order_form.spec.ts`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 새 시험 통과 수(4/4 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험, §2 새 함수, §3 항목 1~2, §4 e2e 모의 네 줄, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 내용 바꾸기 금지 — §1 새 시험과 src/lib/v2/__tests__/idem_b3.ui.test.tsx:139·src/lib/scm/priceMasterEngine.test.ts:1 의 기대값·단언(toBe·toEqual·toHaveLength·toBeNull·toHaveBeenCalledTimes)을 고치거나 지우거나 skip 하지 마라. 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- src/lib/scm/priceMasterEngine.ts:85 findContractPrice·:15 isContractValid 수정 금지(통화 KRW 거름·날짜 비교를 바꾸지 마라). src/types/priceMaster.ts:6 타입 수정 금지.
- 서버 파일 수정 금지 — src/server/resources/domains/master2_item.ts:126 filters 에 키를 더하지 마라(이 계약은 item_id·status 처럼 이미 허용된 키만 쓴다). src/server/db/pool.ts:1 에 타입 파서를 더하지 마라. 마이그레이션 추가 금지.
- src/hooks/sales/useClientPriceList.ts:30 거래처 단가표 훅 수정 금지(쓰기 경로까지 재설계가 필요해 이 계약 밖).
- --no-verify 금지. owns 밖 파일 수정 금지.
