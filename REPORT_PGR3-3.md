# REPORT PGR3-3 — 재고·물류·외주 자원 등록

## 1. 수정 파일 (owns 대조)
모두 owns 범위 안. 커밋 b681dcc2 (절별 3분할 대신 1커밋 — 헬퍼·집계·시험 도우미가 세 절에 공유돼 분리 불가).
- src/server/resources/domains/inventory_logistics.ts (집계, `inventorylogisticsResources`)
- ..._stock.ts (7절 7개) · ..._ledger.ts (7절 원장 5개) · ..._logistics.ts (8절 6개) · ..._parcel.ts (8절 3개) · ..._subcontract.ts (12절 5개) · ..._zod.ts (열 타입 헬퍼)
- tests/pg/pgr3_3_registry.test.ts, pgr3_3_flow_stock/logistics/subcontract.test.ts, pgr3_3_helpers.test.ts
- tests/pg/fixtures/pgr3_3_seed.ts, pgr3_3_flow.ts
- _prod_batches/PGR3-3/COMMIT_MSG.txt, REPORT_PGR3-3.md
- 건드리지 않음: index.ts·registry.ts·types.ts·sql.ts·redact.ts·master.ts·db·src/app (git diff 2af7b4d2 --quiet exit 0). PLAN.md 는 커밋에 넣지 않음(작업 전부터 ` M` 상태).

## 2. 등록 수
- 자원 26개 / 도메인 지도 7(12)·8(9)·12(5) 테이블 26개. **빠뜨린 테이블 없음**(시험 EXCLUDED_TABLES = []).
- 도메인 지도 파일에서 파싱한 테이블 집합 = 등록 집합을 시험ⓐ가 단언.

## 3. readOnly (10개)
- ③ 원장·이력·스냅샷·결과: stock_movement(추가 전용), stock_balance(트리거 갱신), inventory_valuation_layer(정정행 방식), abc_xyz_analysis(분석 결과 스냅샷)
- ② 확정 상태 문서의 하위 행: stock_movement_allocation(부모 POSTED), inventory_count_line(부모 APPROVED·POSTED), subcontract_order_line / _material_issue / _receipt / _settlement(부모 ISSUED·SETTLED)
- ① tax_unit_id NOT NULL 테이블: **없음**(26개 모두 nullable) — 해당 없음.
- 판단 사항: inventory_valuation_layer 는 이름에 `_ledger` 등이 없지만 이동별 원가 층(정정행 보유)이라 원장으로 봄. inventory_reservation 은 트리거·확정 상태가 없어 일반 문서로 둠.

## 4. 도메인 지도 ↔ 스키마 차이 / 판단
- 상태 이름은 모두 일치. 초기 상태도 테이블 기본값과 일치(LOT AVAILABLE, 실사 DRAFT, 배송 PLANNED, 배차 DRAFT, 오류 OPEN, 외주 DRAFT, 이동 PENDING).
- 지도 `SHIPPED → DELIVERED/CANCELLED`, 배차표 `RELEASED → CLOSED/CANCELLED`, 외주 `RECEIVED → SETTLED/CANCELLED` 는 `/` 를 대안으로 그대로 간선화(예: SHIPPED→CANCELLED). 시험의 예외 목록은 비어 있음.
- check 제약에는 있으나 지도 줄에 없는 상태: inventory_count CANCELLED, parcel_issue CANCELLED(전이는 지도 줄대로만 등록, 취소는 cancel 라우트).
- 지도 줄이 없는 status 열(warehouse·inventory_serial·inventory_reservation·carrier·vehicle·driver·freight_cost·parcel_contract)은 transitions 없이 DB 기본값 사용.
- 문서번호 약어(지도에 없어 정함): CNT(실사)·SHP(배송, 기존 DocumentType)·DSP(배차표)·SCO(외주 발주). 번호 형식 `PFX-YYYY-NNNNNNNN`.
- createSchema 에서 뺀 열: **driver.phone_ciphertext(bytea)** — hiddenColumns 로만 둠. 그 밖에 bytea·배열·tsvector 열 없음.
- updateSchema 생략: carrier(수정 가능한 열이 키·부모 FK 뿐), readOnly 10개. freight_cost 는 금액 확정 열이라 cost_type 만 수정 허용(정정은 취소 후 재등록). 부모 FK(warehouse_id·item_id·shipment_id 등)와 키(code·lot_no 등)는 수정 제외.
- listColumns 가 6개 미만인 자원이 있음(열이 적은 테이블: warehouse 4개 등). 열을 지어내지 않음.
- 시험 DB 이름 `cobil_pgtest_r3_<랜덤>`. 클러스터 경합(`tuple concurrently updated`)은 fixtures/pgr3_3_seed.ts 안에서 최대 12회 재시도(PLAN 허용 범위). 전체 하네스·전체 시험은 지시대로 돌리지 않음.

## 5. 범위 밖 발견
- 하위 행 4+2개를 readOnly 로 둔 탓에 외주·실사 하위 행은 v2 API 로 생성할 수 없다(범용 장치에 부모 상태 검사가 생기면 재검토).
- prettier --check 는 이 저장소 전체에서 경고(CRLF 설정 추정). verify 에 없어 건드리지 않음.

## 6. 실행 기록
```
git log --oneline -10
b681dcc2 feat(resources): PGR3-3 재고·물류·외주 26개 테이블 자원 등록과 v2 API 시험
2af7b4d2 docs(resources): PGR3-0c 작업 완료 보고서 작성
6f953032 fix(resources): PGR3-0c v2/r 라우트 핸들러 params 타입 단일 Promise 로 통일
33904663 fix(resources): PGR3-0c 민감 열 정규식 숨김 규칙 보강
b754f1a1 fix(resources): PGR3-0c status 없는 테이블 목록 SQL 생성 보정
9459d794 merge: PGR3-0b 통합
fe702638 merge: PGR2G 통합
94f0010e fix(api): PGR2G 오류 원문 노출 제거·params 타입·v2 구독 게이트 등록·환율 null 처리
96b1efde docs(resources): PGR3-0b 작업 완료 보고서 작성
30f44421 feat(resources): PGR3-0b 민감 열 및 hiddenColumns 숨김(redactRow/toResponseRow) 구현

git log -1 --format=%s
feat(resources): PGR3-3 재고·물류·외주 26개 테이블 자원 등록과 v2 API 시험
```

verify 항목별(전체 vitest 는 지시로 이 레인 시험만 실행; 클로드가 합칠 때 전체 실행):
```
npx tsc --noEmit -p .                                  -> exit 0
npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_3_ ->  Test Files 5 passed (5) / Tests 17 passed (17), exit 0
node scripts/harness/line-guard.mjs                    -> PASS (200줄 초과 0, 기준선 0), exit 0
npx eslint src/server tests/pg --max-warnings=0        -> exit 0
node scripts/harness/error-leak-guard.mjs              -> PASS (94 / 기준선 94), exit 0
git diff --name-only --diff-filter=MD 2af7b4d2 -- tests/pg   -> (빈 출력)
git diff --quiet 2af7b4d2 -- db src/server/http ... master.ts -> exit 0
```