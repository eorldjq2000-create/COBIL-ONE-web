---
intent: "PGR134-FILTERFIX: 범용 목록 API 는 허용 목록 밖 쿼리 키를 400 FILTER_NOT_ALLOWED 로, 없는 리소스를 404 로 거부한다(src/app/api/v2/r/[resource]/route.ts:42~56). 품질 SQM 탭은 parties 를 party 테이블에 없는 party_type 필터로 불러 늘 거부되고 오류를 빈 목록으로 삼켜 공급사 품질 보고서가 언제나 비어 있다(공급사 이름도 목록에 없는 p.name 을 읽어 uuid 로 보인다). 출하 생성 훅은 레지스트리에 없는 'locations' 를 불러 출고 창고 목록이 늘 실패한다. 또 품질 클레임 품목명과 안전보건 검토의 검토자·기간·요약을 지어낸 값('품질 결함 자재', '대표이사', '2026 하반기')으로 채워 법정 안전문서에 가짜 서명자처럼 보인다"
risk: medium
base: 7e042fe1
bundle: "같은 증상(목록 조회가 조용히 비거나 지어낸 값으로 채움) 화면 4곳을 한 계약으로 묶음"
owns:
  - src/components/qms/tabs/QmsSqmTab.tsx
  - src/components/qms/__tests__/qms_sqm_suppliers.ui.test.tsx
  - src/hooks/useShipmentCreator.ts
  - src/hooks/useQualityClaims.ts
  - src/app/[lang]/ehs/page.tsx
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(7e042fe1). parties 정의 src/server/resources/domains/master.ts:12~30 — listColumns ['party_code','legal_name','trade_name','tax_number'], filters ['party_code','status']. party 테이블(db/migrations/0001_init.sql:242~252)에는 party_type 이 없고 역할은 party_role 테이블(0001_init.sql:289)에 있다 — 공급사만 거르려면 별도 설계가 필요하므로 이번에는 필터를 빼고 모든 거래처를 받는다(검사 실적이 0인 거래처는 QmsSqmTab.tsx:60 의 s.total === 0 continue 로 이미 빠진다). 매입·공급사 화면 다수가 legal_name 을 먼저 쓴다(src/hooks/usePurchaseOrders.ts:33, src/hooks/finance/useClientLedger.ts:37). 출하 생성 훅의 선택값은 출고 위치로 쓰인다(src/hooks/useShipmentCreator.ts:76·141 from_location_id) → 레지스트리의 'stock-locations'(src/server/resources/domains/inventory_logistics_stock.ts:81, listColumns warehouse_id·parent_id·code·name·location_type)가 맞다. 이 훅 시험 src/lib/v2/__tests__/idem_b2.ui.test.tsx:165~185 는 v2List 호출 횟수(2회)만 단언하며 수정 없이 통과해야 한다. quality_claim 테이블(0001_init.sql:1389~1402)에는 품목명·수량 열이 없다(품목은 item_id). ehs-reviews listColumns 는 source_type·source_id·reviewed_at·conclusion·status·created_at 뿐이다(src/server/resources/domains/groupware_service_ehs.ts:144 근처) — reviewer_name·reviewer_rank·target_period·summary 원천 없음. 시험: src/app/[lang]/ehs/__tests__/ehs_dashboard.ui.test.tsx, src/app/[lang]/orders/quality-claims/__tests__/quality_claims.ui.test.tsx 는 수정 없이 통과해야 한다(지어낸 문구를 단언하지 않음, grep 확인)"
tests_checked:
  - "src/lib/v2/__tests__/idem_b2.ui.test.tsx, src/app/[lang]/ehs/__tests__/ehs_dashboard.ui.test.tsx, src/app/[lang]/orders/quality-claims/__tests__/quality_claims.ui.test.tsx — 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts qms_sqm_suppliers.ui idem_b2.ui ehs_dashboard.ui quality_claims.ui && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 1
open:
  - none
---

# PGR134-FILTERFIX — 거부되는 목록 조회 고치기, 지어낸 표시값 걷어내기

이 계약의 커밋 명령: `git commit -m "PGR134-FILTERFIX: 품질 SQM 공급사 조회·출하 출고위치 조회를 서버가 받는 형태로 고치고 지어낸 표시값을 걷어냄"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일을 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 그 뒤 `npx vitest run -c vitest.ui.config.mts qms_sqm_suppliers.ui` 를 포그라운드로 돌려 실패하는 시험 이름과 실패한 단언을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 2개 모두 실패.

`src/components/qms/__tests__/qms_sqm_suppliers.ui.test.tsx`:
```tsx
// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('@/lib/v2/client', () => ({
  v2List: vi.fn(async (resource: string) => {
    if (resource === 'parties') return { rows: [{ id: 'p-1', party_code: 'S-001', legal_name: '한빛부품', trade_name: null }], limit: 100, offset: 0 };
    if (resource === 'quality-inspections') return { rows: [{ id: 'i-1', source_id: 'p-1', status: 'PASSED' }, { id: 'i-2', source_id: 'p-1', status: 'FAILED' }], limit: 200, offset: 0 };
    return { rows: [], limit: 100, offset: 0 };
  }),
}));

import { v2List } from '@/lib/v2/client';
import { QmsSqmTab } from '../tabs/QmsSqmTab';

afterEach(() => {
  cleanup();
  vi.mocked(v2List).mockClear();
});

describe('PGR134 품질 SQM 공급사 조회', () => {
  it('거래처 목록은 서버가 받는 키만 보낸다(party_type 필터 없음)', async () => {
    render(<QmsSqmTab />);
    await waitFor(() => expect(v2List).toHaveBeenCalledTimes(2));
    const partiesCall = vi.mocked(v2List).mock.calls.find((c) => c[0] === 'parties');
    expect(partiesCall?.[1]).toEqual({ limit: 100 });
  });

  it('공급사 이름은 legal_name 으로 보인다', async () => {
    render(<QmsSqmTab />);
    expect(await screen.findByText('한빛부품')).toBeTruthy();
  });
});
```

주의: 첫 시험은 지금 코드에서도 parties 를 부르지만 두 번째 인자에 filters 가 있어 toEqual 이 실패해야 한다. 두 번째 시험은 지금 코드가 p.name(없음) 대신 id 'p-1' 을 보여 실패해야 한다.

### §2 고칠 줄 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base 기준이다. 각 항목은 "파일:줄 의 찾을 줄 → 바꿀 줄" 이다.

1. src/components/qms/tabs/QmsSqmTab.tsx:40 `        v2List<any>('parties', { filters: { party_type: 'SUPPLIER' }, limit: 100 }).catch(() => ({ rows: [] })),` → `        v2List<any>('parties', { limit: 100 }).catch(() => ({ rows: [] })),`
2. src/components/qms/tabs/QmsSqmTab.tsx:46 `      for (const p of partyRows) supplierMap.set(p.id, { name: p.name || p.id, total: 0, passed: 0 });` → `      for (const p of partyRows) supplierMap.set(p.id, { name: p.legal_name || p.trade_name || p.party_code || p.id, total: 0, passed: 0 });`
3. src/hooks/useShipmentCreator.ts:61 `    v2List<any>("locations", { limit: 100 })` → `    v2List<any>("stock-locations", { limit: 100 })`
4. src/hooks/useQualityClaims.ts:45 `        item_name: r.defect_description || "품질 결함 자재",` → `        item_name: r.defect_description || "-",`
5. src/app/[lang]/ehs/page.tsx:88 `        branch_uid: rev.tax_unit_id || rev.branch_uid || '', target_period: rev.target_period || rev.source_type || '2026 하반기',` → `        branch_uid: rev.tax_unit_id || rev.branch_uid || '', target_period: rev.target_period || rev.source_type || '',`
6. src/app/[lang]/ehs/page.tsx:90 `        reviewer_name: rev.reviewer_name || '대표이사', reviewer_rank: rev.reviewer_rank || '대표이사',` → `        reviewer_name: rev.reviewer_name || '', reviewer_rank: rev.reviewer_rank || '',`
7. src/app/[lang]/ehs/page.tsx:91 `        summary: rev.summary || rev.conclusion || '안전보건 관리체계 이행 상태 점검',` → `        summary: rev.summary || rev.conclusion || '',`

(항목 5~7 의 줄 번호가 다르면 찾을 줄 글자로 찾아라. 같은 파일의 mappedRisks·mappedInspections·mappedIncidents 블록은 건드리지 마라.)

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. 끝날 때까지 기다린다. exit 0 이면:
`git add src/components/qms/tabs/QmsSqmTab.tsx src/components/qms/__tests__/qms_sqm_suppliers.ui.test.tsx src/hooks/useShipmentCreator.ts src/hooks/useQualityClaims.ts "src/app/[lang]/ehs/page.tsx"`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 새 시험 통과 수(2/2 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 파일, §2 의 항목 1~7, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 내용 바꾸기 금지 — §1 새 시험과 src/lib/v2/__tests__/idem_b2.ui.test.tsx:172 의 호출 횟수 단언(toHaveBeenCalledTimes(2)) 등 기존 시험의 기대값·단언(toEqual·toBeTruthy·toHaveBeenCalledTimes)을 고치거나 지우거나 skip 하지 마라. 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- 서버 파일 수정 금지 — src/server/resources/domains/master.ts:30 의 parties filters 에 키를 더하지 마라. src/app/api/v2/r/[resource]/route.ts:42 수정 금지. 마이그레이션 추가 금지.
- src/hooks/useQualityClaims.ts:46 defect_qty 줄 수정 금지(원천 열이 없어 사장님 결정 대기). src/hooks/useShipmentCreator.ts:64 이름 표시 줄 수정 금지.
- --no-verify 금지. owns 밖 파일 수정 금지.
