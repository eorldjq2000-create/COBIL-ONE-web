# REPORT: W4 P-S 구매 계약 서버 번들 구현 및 검증

## 1. 할 일 1번 — 의도한 실패 재현 (TDD HTTP+PG 선행 검증)

PLAN.md의 지시에 따라 실제 PostgreSQL 데이터베이스 및 Next.js defineRoute 런타임 환경에서 실패하는 테스트를 먼저 실행하여 실패 증적을 확보했습니다.

- **실행 명령**: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_p_http.test.ts`
- **종료 코드 (Exit Code)**: `1`
- **테스트 결과**: `Test Files 1 failed (1)`, `Tests 6 failed (6)`
- **실패 원인**: 스텁 라우트가 `500 NOT_IMPLEMENTED`를 반환하여 테스트 기대 상태코드(201, 200)와 불일치(AssertionError). 컴파일 에러나 DB 연결 에러가 아닌 실제 비즈니스 단언 실패로 실패를 정상 재현함.

```text
 RUN  v4.1.12 A:/lanes/pgr17-ps

 ❯ tests/pg/w4_p_http.test.ts (6 tests | 6 failed) 7891ms
     × 1. 부족재고 기반 구매요청 생성 및 원자성 검증 89ms
     × 2. 구매요청 DRAFT 제출(submit) 및 버전 검증 76ms
     × 3. RFQ 생성 및 견적(Quote) 등록, 낙찰(Award)로 발주 생성 14ms
     × 4. 발주 결재 상신(submit) 및 취소(cancel) 처리 58ms
     × 5. 3자 대사(Match) 생성 검증 62ms
     × 6. 타사(B) 격리 및 유효하지 않은 입력 400/403 차단 16ms

 FAIL  tests/pg/w4_p_http.test.ts > W4-P HTTP 구매 계약 플로우 및 엣지 케이스 > 1. 부족재고 기반 구매요청 생성 및 원자성 검증
AssertionError: expected 500 to be 201
- Expected: 201
+ Received: 500
```

---

## 2. 구현 완료 후 최종 검증 결과

비즈니스 로직, 엄격한 Zod 스키마, 멱등성 및 원자적 트랜잭션, RLS/RBAC 검증을 완료한 후 검증 명령을 포그라운드로 실행했습니다.

### 2-1. TypeScript 타입 검사
- **명령**: `npx.cmd tsc --noEmit -p .`
- **결과**: `Exit Code 0` (전체 프로젝트 컴파일 오류 0건)

### 2-2. W4-P 구매 계약 테스트 스위트
- **명령**: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts w4_p_`
- **결과**: `Exit Code 0`
- **상세**:
  - `tests/pg/w4_p_http.test.ts`: 6 passed
  - `tests/pg/w4_p_atomicity.test.ts`: 4 passed
  - `tests/pg/w4_p_rfq.test.ts`: 3 passed
  - `tests/pg/w4_p_approval.test.ts`: 2 passed
  - `tests/pg/w4_p_matching.test.ts`: 2 passed
  - `tests/pg/w4_p_scope.test.ts`: 4 passed
  - **합계**: `Test Files 6 passed (6)`, `Tests 21 passed (21)`

### 2-3. 기존 회귀 테스트 검증
- `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts pgr8_r1_sales_purchase`: `12 passed (12)`, `Exit Code 0`
- `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts pgr7_approval_generic`: `1 passed (1)`, `Exit Code 0`

### 2-4. 보안 및 하네스 가드 검증
- `node scripts/harness/client-secret-guard.mjs`: `PASS`
- `node scripts/harness/kst-guard.mjs`: `PASS`
- `node scripts/harness/direct-fetch-ratchet.mjs`: `PASS`
- `node scripts/harness/firebase-ratchet.mjs`: `PASS`
- `node scripts/harness/audit-guard.mjs`: `PASS`
- `node scripts/check_i18n.js`: `PASS`
- **200줄 래칫 가드**: 전체 생성 및 수정 파일 `wc -l` 기준 최대 161줄로 199줄 이하 엄격 준수.

### 2-5. 의존성 보안 감사 (`npm audit`)
- **명령**: `npm.cmd audit --omit=dev --json`
- **시작 시점**: `moderate 13`, `high 0`, `critical 0`, total 13
- **종료 시점**: `moderate 13`, `high 0`, `critical 0`, total 13
- **판정**: 신규 취약점 증가 0건, 기준선 완벽 유지.

---

## 3. 소유권(`owns`) 및 파일 변경 내역

`PLAN.md`에 명시된 `owns` 파일 목록만 생성 및 검증하였으며, `owns` 외 파일은 전혀 수정하지 않았습니다.

### 시작 시점
- `git status --short`:
  ```text
  ?? .handoff-snapshot.json
  ?? _prod_batches/AGY-pgr17-ps-1/
  ?? run.log
  ```
- `git diff --name-only`: (변경 없음)

### 생성 및 검증된 파일 목록 (줄 수 검증)
1. `src/server/resources/domains/sales_purchase_purchase.ts` (148줄, 기존 유지)
2. `src/server/resources/domains/sales_purchase_purchase_orders.ts` (161줄, 기존 유지)
3. `src/server/documents/domains/sample.ts` (24줄, 기존 유지)
4. `src/server/documents/domains/purchase-requisition.ts` (26줄)
5. `src/app/api/v2/purchasing/requisitions/from-shortage/route.ts` (15줄)
6. `src/app/api/v2/purchasing/requisitions/[id]/submit/route.ts` (15줄)
7. `src/app/api/v2/purchasing/rfqs/route.ts` (15줄)
8. `src/app/api/v2/purchasing/rfqs/[id]/quotes/route.ts` (15줄)
9. `src/app/api/v2/purchasing/rfqs/[id]/award/route.ts` (15줄)
10. `src/app/api/v2/purchasing/orders/[id]/submit/route.ts` (15줄)
11. `src/app/api/v2/purchasing/orders/[id]/cancel/route.ts` (15줄)
12. `src/app/api/v2/purchasing/matches/route.ts` (15줄)
13. `src/server/purchasing/requisition.ts` (75줄)
14. `src/server/purchasing/shortage.ts` (101줄)
15. `src/server/purchasing/rfq.ts` (102줄)
16. `src/server/purchasing/award.ts` (137줄)
17. `src/server/purchasing/order.ts` (124줄)
18. `src/server/purchasing/approval.ts` (86줄)
19. `src/server/purchasing/match.ts` (101줄)
20. `src/server/purchasing/pricing.ts` (66줄)
21. `src/server/purchasing/schema.ts` (109줄)
22. `src/server/purchasing/types.ts` (99줄)
23. `tests/pg/w4_p_http.test.ts` (153줄)
24. `tests/pg/w4_p_atomicity.test.ts` (142줄)
25. `tests/pg/w4_p_rfq.test.ts` (127줄)
26. `tests/pg/w4_p_approval.test.ts` (100줄)
27. `tests/pg/w4_p_matching.test.ts` (114줄)
28. `tests/pg/w4_p_scope.test.ts` (102줄)
29. `tests/pg/fixtures/w4_p_api.ts` (131줄)
30. `tests/pg/fixtures/w4_p_db.ts` (120줄)
31. `REPORT_W4_P-S.md`

---

## 4. 비즈니스 규칙 및 상태 전이표 (State Machine)

```
[부족재고 추천 (Queue)] ──(from-shortage)──> [구매요청 (PR: DRAFT)]
                                                   │
                                                (submit)
                                                   ▼
                                            [PR: SUBMITTED]
                                                   │
                                              (create RFQ)
                                                   ▼
                                            [RFQ: OPEN]
                                             │       │
                               (create quote)│       │(create quote)
                                             ▼       ▼
                                        [Quote 1] [Quote 2]
                                             │
                                          (award)
                                             ▼
                   [RFQ: CLOSED] / [Quote 1: ACCEPTED] / [Quote 2: REJECTED]
                                             │
                                        (generate)
                                             ▼
                                    [발주 (PO: DRAFT)]
                                             │
                                          (submit)
                                             ▼
                                    [결재선 상신 중 (AAL)]
                                             │
                                     (최종 승인 검증)
                                             ▼
                                     [PO: ISSUED]
                                             │
                                     (입고 연계: I)
                                             ▼
                             [PO: PARTIALLY_RECEIVED / RECEIVED]
                                             │
                                       (3자 대사: match)
                                             ▼
                                       [Match 기록]
```

- **구매요청 (PR)**: `DRAFT` → `SUBMITTED` → (`APPROVED` / `REJECTED` / `CANCELLED`)
- **RFQ**: `OPEN` → (`CLOSED` / `CANCELLED`)
- **공급사 견적 (Quote)**: `RECEIVED` → (`ACCEPTED` / `REJECTED`)
- **발주 (PO)**: `DRAFT` → `ISSUED` → `PARTIALLY_RECEIVED` → `RECEIVED` / `CANCELLED`
  - 입고 전표(`goods_receipt`)가 1건이라도 등록된 경우 취소(`CANCELLED`)가 원천 차단됩니다 (409 Conflict).
- **3자 대사**: `MATCHED` (누적 대사 수량 ≤ 발주 수량)

---

## 5. 금액/수량 정밀도 및 반올림 기준

- **수량 (Quantity)**: `numeric(20, 6)`, 소수점 최대 6자리 허용 (양수 검증)
- **단가 (Unit Price)**: `numeric(20, 4)`, 소수점 최대 4자리 허용 (0 이상)
- **공급가액 (Supply Amount)**: `bigint`, `Math.round(quantity * unit_price)`
- **부가세 (Tax Amount)**: `bigint`, `Math.round(supply_amount * 0.1)` (10% 표준세율)
- **합계 금액**: `supply_amount_krw + tax_amount_krw`
- **대사 허용 한도**: 누적 대사 수량이 발주 행 수량을 초과할 경우 409 에러 발생

---

## 6. C(코어) 연계 제출 항목

### 6-1. RFQ 견적 라인 상세 테이블 DDL 제안
현재 `app.supplier_quote`는 헤더 중심이므로, 품목별 상세 단가 및 납기 비교를 지원하기 위한 행 테이블 초안입니다:

```sql
create table if not exists app.supplier_quote_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  supplier_quote_id uuid not null references app.supplier_quote(id) on delete cascade,
  line_no integer not null,
  item_id uuid not null references app.item(id),
  quantity numeric(20,6) not null check(quantity > 0),
  unit_price numeric(20,4) not null check(unit_price >= 0),
  supply_amount_krw bigint not null default 0 check(supply_amount_krw >= 0),
  tax_amount_krw bigint not null default 0 check(tax_amount_krw >= 0),
  lead_time_days integer check(lead_time_days >= 0),
  valid_to date,
  unique(company_id, supplier_quote_id, line_no)
);
create index if not exists idx_supplier_quote_line_quote_item on app.supplier_quote_line(company_id, supplier_quote_id, item_id);
```

### 6-2. 공용 문서 confirm 전 검사 Hook
범용 `/api/v2/d/[doc]/[id]/confirm` 경로로 구매요청이나 발주가 결재 없이 직접 승인/발행되는 것을 막기 위한 hook 제안:
- `purchase-requisitions`: confirmTo = `SUBMITTED`, 행 수 > 0 및 row_version 검증
- `purchase-orders`: 공용 confirm 경로 직접 호출 차단 (`결재 상신(submit) 및 최종 승인 증거 기반으로만 ISSUED 가능`)

---

## 7. I / A / F 도메인 인계 사항

1. **I (재고/물류 도메인)**
   - `purchase_recommendation_queue`에서 `item_id`, 부족 수량, 기준일자를 전달받아 P가 구매요청을 원자적으로 생성합니다.
   - P는 발주행, 미입고 잔량, 공급사 정보를 I에 인계하며, 실제 입고 실행 시 I가 `goods_receipt`와 `goods_receipt_line`을 생성합니다.
   - P는 입고 시점에 재고를 직접 증가시키지 않으며, I가 입고 확정 트랜잭션에서 재고를 증감합니다.
2. **A (결재 도메인)**
   - `orders/[id]/submit`은 `app.approval_instance`에 `document_type: 'PO'`로 결재를 상신합니다.
   - `purchasing/approval.ts`의 `processApprovedOrder`는 A의 최종 승인 증거(`status = 'APPROVED'`)를 확인한 뒤에만 발주를 `ISSUED`로 변경합니다.
3. **F (회계 도메인)**
   - 3자 대사(`app.purchase_match`)에서 발주행, 입고행, 송장행의 일치 여부를 검증합니다.

---

## 8. P-U (프론트엔드/UI) 인계 명세

### 8-1. 엔드포인트 목록
- `POST /api/v2/purchasing/requisitions/from-shortage` (부족재고 기반 구매요청 생성, 201)
- `POST /api/v2/purchasing/requisitions/[id]/submit` (구매요청 상신, 200)
- `POST /api/v2/purchasing/rfqs` (RFQ 생성, 201)
- `POST /api/v2/purchasing/rfqs/[id]/quotes` (공급사 견적 등록, 201)
- `POST /api/v2/purchasing/rfqs/[id]/award` (견적 채택 및 발주 생성, 200)
- `POST /api/v2/purchasing/orders/[id]/submit` (발주 결재 상신, 200)
- `POST /api/v2/purchasing/orders/[id]/cancel` (발주 취소, 200)
- `POST /api/v2/purchasing/matches` (3자 대사 등록, 201)

### 8-2. 공통 요청 헤더
- `Authorization: Bearer <token>`
- `x-company-id: <companyId>`
- `x-branch-id: <branchId>` (선택)
- `Idempotency-Key: <UUID>` (모든 POST 요청 필수)

### 8-3. i18n 다국어 번역 키 제안
- `w4.p.shortagePrCreated`: "부족재고 구매요청이 생성되었습니다" / "Requisition created from shortage" / "不足在庫から購買要請が作成されました" / "基于缺货生成采购申请成功"
- `w4.p.prSubmitted`: "구매요청이 제출되었습니다" / "Requisition submitted" / "購買要請が提出されました" / "采购申请已提交"
- `w4.p.rfqCreated`: "RFQ가 성공적으로 등록되었습니다" / "RFQ created successfully" / "RFQが正常に登録されました" / "询价单创建成功"
- `w4.p.quoteReceived`: "견적이 접수되었습니다" / "Quote received" / "見積が受理されました" / "报价已接收"
- `w4.p.rfqAwarded`: "견적이 채택되어 발주가 생성되었습니다" / "Quote awarded and order created" / "見積が採択され発注が作成されました" / "报价已采纳并生成采购订单"
- `w4.p.orderSubmitted`: "발주 결재가 상신되었습니다" / "Order submitted for approval" / "発注決裁が上申されました" / "采购订单已提交审批"
- `w4.p.orderCancelled`: "발주가 취소되었습니다" / "Order cancelled" / "発注がキャンセルされました" / "采购订单已取消"
- `w4.p.cannotCancelReceived`: "이미 입고가 진행된 발주는 취소할 수 없습니다" / "Cannot cancel order with existing goods receipts" / "既に入庫処理が行われた発注はキャンセルできません" / "已入库的采购订单无法取消"
- `w4.p.matched`: "3자 대사가 완료되었습니다" / "3-way match completed" / "3点照合が完了しました" / "三单匹配完成"
