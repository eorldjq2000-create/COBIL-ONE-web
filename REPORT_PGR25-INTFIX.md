# PGR25-INTFIX 검증 및 인계 보고

## 1. 실패 원문

명령: `npx vitest run -c vitest.pg.config.mts tests/pg/w4_l_atomicity.test.ts` — exit 1.

```text
 RUN  v4.1.12 A:/lanes/pgr25-intfix

 ❯ tests/pg/w4_l_atomicity.test.ts (5 tests | 1 failed) 3770ms
     × F 계정 부재는 이미 시도한 출하·수불까지 같은 트랜잭션에서 롤백한다 84ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_l_atomicity.test.ts > W4 기존 출하 원자성 HTTP+PG > F 계정 부재는 이미 시도한 출하·수불까지 같은 트랜잭션에서 롤백한다
AssertionError: expected 409 to be 500 // Object.is equality

- Expected
+ Received

- 500
+ 409

 ❯ tests/pg/w4_l_atomicity.test.ts:32:31
     30|     try {
     31|       const response = await createShipment(logisticsRequest(env, '/api/v2/shipments', seeded.legacyBody));
     32|       expect(response.status).toBe(500);
       |                               ^
     33|       expect((await response.json()).error.code).toBe('ACCOUNTS_CONFIG_ERROR');
     34|       expect(await logisticsCounts(env)).toEqual(before);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 4 passed (5)
   Start at  21:27:27
   Duration  4.96s (transform 558ms, setup 0ms, import 944ms, tests 3.77s, environment 0ms)
```

## 2. 원인 판정 (Root Cause Analysis)

- **문제 분석**:
  `tests/pg/w4_l_atomicity.test.ts`의 `F 계정 부재는 이미 시도한 출하·수불까지 같은 트랜잭션에서 롤백한다` 테스트는 출하(`POST /api/v2/shipments`) 진행 중 회계 매출 전표(`createSalesJournalEntry`) 발행 단계에서 계정과목(`app.account`)이 비활성화/취소 상태일 때, 트랜잭션 내에서 선행 수행된 출하 및 수불(`app.stock_movement`)이 모두 안전하게 롤백되는지 검증하는 테스트이다.

- **원인 판정**:
  - L-S(물류) 단독 브랜치 시절 `src/server/finance/createSalesJournalEntry.ts`는 임시 스텁으로 구현되어 필수 계정과목 누락 시 `throw new HttpError(500, 'ACCOUNTS_CONFIG_ERROR', ...)`로 500 상태를 반환하도록 작성되었고, 테스트 단언문도 `expect(response.status).toBe(500)`으로 고정되어 있었다.
  - F-S(재무 서비스)가 통합 합류(`e31b7b9f`)하면서, `createSalesJournalEntry.ts`가 정식 재무 표준 모듈 `reject('ACCOUNTS_CONFIG_ERROR')`(`src/server/finance/w4/schema.ts`)를 호출하도록 표준화되었다.
  - F-S 재무 스키마 규격에서 도메인 설정 누락/충돌은 `reject(code, status = 409)` 유틸리티를 통해 HTTP 409(CONFLICT) 상태 코드로 처리된다.
  - 따라서 트랜잭션 원자적 롤백 기능(`logisticsCounts` 불변, 재고 잔액 불변)과 에러 코드(`ACCOUNTS_CONFIG_ERROR`)는 완벽히 유지되고 있었으나, HTTP 상태 코드가 스텁의 500에서 F-S 표준 규격인 409로 정규화됨에 따라 단언 불일치(409 vs 500)가 발생한 것이다.

## 3. 수정 및 보강 내용 (Fixes Applied)

- **`tests/pg/w4_l_atomicity.test.ts` 보정**:
  1. `F 계정 부재는 이미 시도한 출하·수불까지 같은 트랜잭션에서 롤백한다`:
     - F-S 통합 표준 응답에 맞추어 상태 코드 단언을 `expect(response.status).toBe(409)`로 정합화.
     - 에러 코드 `ACCOUNTS_CONFIG_ERROR`, `logisticsCounts` 불변, `stock_balance` 불변 검증은 그대로 유지하여 원자적 롤백 성질을 철저히 검증.
  2. `계정이 있으면 출하·수불·전표가 함께 확정된다` 성공 테스트 추가:
     - 정상 계정 조건에서 `POST /api/v2/shipments` 요청 시 HTTP 201 반환.
     - 출하 상태 `SHIPPED`, 전표 상태 `POSTED`.
     - 카운트 증감: 출하 1건, 수불 2행(품목별 2건), 전표 1건 정상 증가.
     - 출하 문서 및 전표 연계(`source_type='SHIPMENT'`, `source_id=shipment.id`) 데이터베이스 정합성 확인.
     - 수주 상태 `FULFILLED` 전이 확인.

## 4. 최종 검증 (Verification Results)

### TypeScript 컴파일 검사
명령: `npx tsc --noEmit`
결과: exit 0 (오류 0건)

### 단위/통합 테스트 검사
1. `npx vitest run -c vitest.pg.config.mts tests/pg/w4_l_atomicity.test.ts`
```text
 RUN  v4.1.12 A:/lanes/pgr25-intfix

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  21:32:02
   Duration  4.55s (transform 495ms, setup 0ms, import 844ms, tests 3.51s, environment 0ms)
```

2. 관련 물류 W4 전체 테스트 세트 (`w4_l_atomicity.test.ts`, `w4_l_driver.test.ts`, `w4_l_parcel_freight.test.ts`, `w4_l_shipment.test.ts`)
```text
 Test Files  4 passed (4)
      Tests  25 passed (25)
   - tests/pg/w4_l_atomicity.test.ts (6 passed)
   - tests/pg/w4_l_shipment.test.ts (8 passed)
   - tests/pg/w4_l_driver.test.ts (4 passed)
   - tests/pg/w4_l_parcel_freight.test.ts (7 passed)
```

## 5. 변경 파일 목록 (Only owns)
- `tests/pg/w4_l_atomicity.test.ts`
- `REPORT_PGR25-INTFIX.md`
