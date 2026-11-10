# PGR38-US 이행 보고서: 고객 포털 v2 서버 신설 (요약 & 거래명세서)

## 1. 개요 및 소유 파일 (owns) 대조
- **작업 의도**: 고객 포털 v2 서버 2개 신설 (GET `/api/v2/portal/summary`, GET `/api/v2/portal/shipments/{id}/delivery-note`)
- **수정/신규 작성 파일 목록** (owns 100% 일치):
  1. `src/server/portal/w4/summary.ts` (신규 생성, 57줄)
  2. `src/server/portal/w4/deliveryNote.ts` (신규 생성, 91줄)
  3. `src/app/api/v2/portal/summary/route.ts` (신규 생성, 10줄)
  4. `src/app/api/v2/portal/shipments/[id]/delivery-note/route.ts` (신규 생성, 10줄)
  5. `tests/pg/w4_u_summary_delivery.test.ts` (신규 생성, 154줄)
  6. `REPORT_PGR38-US.md` (본 보고서)
- **제약 준수**:
  - owns 외 파일 수정 일절 없음 (기존 `src/server/portal/w4/` 기존 파일 미수정)
  - 모든 신규 파일 200줄 래칫 준수 (전체 199줄 이하)
  - UTF-8 No-BOM 생성 완료
  - Git 커밋 및 Push 미실행 (규칙 준수)

---

## 2. 실패하는 시험 선행 검증 (TDD 레드 단계)
구현 파일 작성 전 `tests/pg/w4_u_summary_delivery.test.ts` 실행 시 모듈 부재로 실패한 원문:

```
 RUN  v4.1.12 A:/lanes/pgr38-us

 ❯ tests/pg/w4_u_summary_delivery.test.ts (0 test)

⎯⎯⎯⎯⎯⎯ Failed Suites 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_u_summary_delivery.test.ts [ tests/pg/w4_u_summary_delivery.test.ts ]
Error: Cannot find module '../../src/app/api/v2/portal/summary/route' imported from A:/lanes/pgr38-us/tests/pg/w4_u_summary_delivery.test.ts
 ❯ tests/pg/w4_u_summary_delivery.test.ts:6:1
      4| import { adminConfig, cleanupTestDb, createTestToken, initTestDb, make…
      5| import { setPool } from '../../src/server/db/pool';
      6| import { GET as getSummary } from '../../src/app/api/v2/portal/summary…
       | ^
      7| import { GET as getDeliveryNote } from '../../src/app/api/v2/portal/sh…
      8|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  no tests
   Start at  21:26:34
   Duration  379ms (transform 50ms, setup 0ms, import 0ms, tests 0ms, environment 0ms)
```

---

## 3. 구현 내용
1. **대시보드 요약 (`src/server/portal/w4/summary.ts`, `src/app/api/v2/portal/summary/route.ts`)**:
   - `definePortalRoute({ method: 'GET', readOnly: true })` 적용
   - `in_progress_orders`: `company_id = session.companyId` 및 `party_id = session.partyId` 조건과 `status IN ('APPROVED', 'PARTIALLY_FULFILLED')` 집계.
   - `shipments_this_month`: `s.sales_order_id = so.id` 조인을 통해 거래처 스코프를 유지하고, `status <> 'CANCELLED'` 및 `(COALESCE(s.shipped_at, s.created_at) AT TIME ZONE 'Asia/Seoul')` 기준 이번 달 건수 집계.
   - `receivable_balance`: `app.open_item` 중 `status IN ('OPEN', 'PARTIALLY_SETTLED')` 및 `original_amount_krw > 0`인 행에 대해 `open_item_allocation`의 배부액을 차감한 잔액을 SQL bigint 레벨에서 정수 합산하여 반환.

2. **거래명세서 (`src/server/portal/w4/deliveryNote.ts`, `src/app/api/v2/portal/shipments/[id]/delivery-note/route.ts`)**:
   - `definePortalRoute({ method: 'GET', readOnly: true })` 적용
   - UUID 정규식 검증 및 `s.company_id = session.companyId AND so.party_id = session.partyId AND s.id = shipmentId` 조회 (불일치 또는 미존재 시 404 NOT_FOUND 반환).
   - `seller`: `company.legal_name`, `company.business_number`.
   - `client`: `party.id`, `party.legal_name`.
   - `items`: `shipment_line`을 `item`, `sales_order_line`과 조인하여 `created_at` 오름차순 정렬, `qty`, `unit_price`, `amount = Math.round(qty * unit_price)` 산출.
   - `total_amount`: 라인별 `amount` 정수 합.

---

## 4. 검증 결과 (`verify` 명령)

### 명령
`npx tsc --noEmit && npx vitest run -c vitest.pg.config.mts tests/pg/w4_u_summary_delivery.test.ts tests/pg/w4_u_`

### 1) TypeScript 타입 검사 (`npx tsc --noEmit`)
- **Exit Code**: 0 (0 에러)

### 2) Vitest 테스트 검증 (`w4_u_` 전체)
- **Exit Code**: 0
- **요약**:
  ```
   RUN  v4.1.12 A:/lanes/pgr38-us

   Test Files  6 passed (6)
        Tests  43 passed (43)
     Start at  21:36:07
     Duration  12.64s (transform 294ms, setup 0ms, import 1.36s, tests 10.12s, environment 1ms)
  ```
- **신규 테스트(`tests/pg/w4_u_summary_delivery.test.ts`) 상세**:
  - 총 14개 `expect` 단언 전부 통과 (exit 0)
    - (a) `in_progress_orders === 2` 통과
    - (b) `shipments_this_month === 1` 통과
    - (c) `receivable_balance === 130000` 통과
    - (d) 명세서 라인별 수량/단가/금액(3002, 1000) 및 합계(4002), 회사 상호, 거래처 상호 검증 통과
    - (e) 타 거래처 출하 404 및 미존재 ID 404 검증 통과
    - (f) 무인증(세션 없음) 요청 시 401 차단 통과

---

## 5. 보안 및 정합성 체크리스트

| 점검 항목 | 대상 위치 | 판정 | 비고 |
|---|---|---|---|
| 인증 강제 | `src/app/api/v2/portal/summary/route.ts` | PASS | `definePortalRoute`를 통한 Bearer 토큰 및 principal 필수 검증 (무인증 401) |
| 인증 강제 | `src/app/api/v2/portal/shipments/[id]/delivery-note/route.ts` | PASS | 동일하게 `definePortalRoute` 래핑으로 인증 강제 |
| 테넌트 & 거래처 격리 (BOLA 방어) | `src/server/portal/w4/summary.ts` | PASS | 모든 집계에 `company_id = session.companyId` 및 `party_id = session.partyId` 엄격 적용 |
| 타 거래처 리소스 차단 | `src/server/portal/w4/deliveryNote.ts` | PASS | 타 거래처 출하 ID 조회 시 404 NOT_FOUND 처리 |
| 부동소수점 오차 방지 | `src/server/portal/w4/summary.ts` | PASS | SQL bigint 기반 잔액 합산 수행 |
| 비밀값 누출 방지 | 전체 신규 파일 | PASS | 비밀값/환경변수 원문 하드코딩 없음 |

---

## 6. 미처리 항목 및 예외 사항
- 미처리 항목: 없음 (0건)
- 작업 범위 밖 변경: 없음 (Only owns 준수)
