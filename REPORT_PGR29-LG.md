# REPORT: PGR29-LG

- **작업명**: PGR29-LG — 통합 브랜치 line-guard FAIL(200줄 초과 3파일) 해소
- **일시**: 2026-11-10
- **수행 원칙**: 단언·시험 케이스 삭제 없음, 기대값 변경 없음, 기능 코드 삭제 없음, 줄 합치기 편법 배제, 포그라운드 실행, 커밋/push 생략, BOM 없음.

---

## 1. 분할 전 시험 결과 원문

명령: `npx vitest run -c vitest.ui.config.mts src/components/warehouse`

```
 RUN  v4.1.12 A:/lanes/pgr29-lg

 Test Files  10 passed (10)
      Tests  34 passed (34)
   Start at  03:58:41
   Duration  15.40s (transform 411ms, setup 0ms, import 3.66s, tests 1.54s, environment 8.18s)
```

---

## 2. 작업 내역

### 2.1 `StockMovementForm.tsx` (203줄 -> 171줄)
- 폼 검증 로직(`validateStockMovement`), 멱등키 보관/재사용 판정 로직(`resolveMovementIdempotencyKey`), 요청 페이로드 빌더(`buildMovementPayload`)를 `src/components/warehouse/stockMovementForm/helpers.ts`(38줄)로 분리
- 컴포넌트 동작 및 UI 이벤트 동일 유지

### 2.2 공용 테스트 헬퍼 분리
- `src/components/warehouse/__tests__/warehouseFormTestSupport.ts`(20줄)
- mock 품목(`mockItems`), mock 위치(`mockLocations`, `mockBranchTransferLocations`), 공용 auth/me 응답 헬퍼(`handleAuthMe`), 테스트 회사 ID(`TEST_COMPANY_ID`) 추출

### 2.3 `BranchTransferForm.ui.test.tsx` (307줄 -> 3개 파일 분할)
- `BranchTransferForm.ui.test.tsx` (124줄): 이동 등록 제출, 연타 방지
- `BranchTransferForm.retry.ui.test.tsx` (85줄): 네트워크 에러 후 재시도 시 멱등키 재사용
- `BranchTransferForm.validation.ui.test.tsx` (106줄): 동일 출발/도착 위치 차단, 입력 검증(빈 품목, 0 수량, 음수 수량), 무한대 수량 거부

### 2.4 `StockMovementForm.ui.test.tsx` (287줄 -> 3개 파일 분할)
- `StockMovementForm.ui.test.tsx` (127줄): 출고 등록 제출, 입고 등록 제출
- `StockMovementForm.retry.ui.test.tsx` (86줄): 네트워크 에러 후 재시도 시 멱등키 재사용
- `StockMovementForm.validation.ui.test.tsx` (87줄): 입력 검증(빈 품목, 0 수량, 음수 수량), 무한대 수량 거부

---

## 3. 분할 후 검증 결과 및 원문 비교

### 3.1 line-guard 검증
명령: `node scripts/harness/line-guard.mjs`

```
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- exit code: 0

### 3.2 tsc 타입 검사
명령: `npx tsc --noEmit`
- 오류 없음 (exit code: 0)

### 3.3 Vitest 테스트 원문
명령: `npx vitest run -c vitest.ui.config.mts src/components/warehouse`

```
 RUN  v4.1.12 A:/lanes/pgr29-lg

 Test Files  14 passed (14)
      Tests  34 passed (34)
   Start at  04:02:59
   Duration  17.46s (transform 349ms, setup 0ms, import 4.10s, tests 1.60s, environment 9.50s)
```
- exit code: 0

### 3.4 테스트 통과 개수 비교
- **분할 전**: Test Files 10 passed, **Tests 34 passed**
- **분할 후**: Test Files 14 passed, **Tests 34 passed**
- 단언 및 테스트 케이스 누락: **0건 (전체 일치)**

---

## 4. 파일 줄 수 확인 (전체 200줄 미만)

| 파일 경로 | 줄 수 | 판정 |
|---|---|---|
| `src/components/warehouse/StockMovementForm.tsx` | 171 | PASS (< 200) |
| `src/components/warehouse/stockMovementForm/helpers.ts` | 38 | PASS (< 200) |
| `src/components/warehouse/__tests__/warehouseFormTestSupport.ts` | 20 | PASS (< 200) |
| `src/components/warehouse/__tests__/BranchTransferForm.ui.test.tsx` | 124 | PASS (< 200) |
| `src/components/warehouse/__tests__/BranchTransferForm.retry.ui.test.tsx` | 85 | PASS (< 200) |
| `src/components/warehouse/__tests__/BranchTransferForm.validation.ui.test.tsx` | 106 | PASS (< 200) |
| `src/components/warehouse/__tests__/StockMovementForm.ui.test.tsx` | 127 | PASS (< 200) |
| `src/components/warehouse/__tests__/StockMovementForm.retry.ui.test.tsx` | 86 | PASS (< 200) |
| `src/components/warehouse/__tests__/StockMovementForm.validation.ui.test.tsx` | 87 | PASS (< 200) |

---

## 5. owns 범위 대조
- `src/components/warehouse/StockMovementForm.tsx` (수정)
- `src/components/warehouse/stockMovementForm/helpers.ts` (신규)
- `src/components/warehouse/__tests__/warehouseFormTestSupport.ts` (신규)
- `src/components/warehouse/__tests__/BranchTransferForm.ui.test.tsx` (수정)
- `src/components/warehouse/__tests__/BranchTransferForm.retry.ui.test.tsx` (신규)
- `src/components/warehouse/__tests__/BranchTransferForm.validation.ui.test.tsx` (신규)
- `src/components/warehouse/__tests__/StockMovementForm.ui.test.tsx` (수정)
- `src/components/warehouse/__tests__/StockMovementForm.retry.ui.test.tsx` (신규)
- `src/components/warehouse/__tests__/StockMovementForm.validation.ui.test.tsx` (신규)
- `REPORT_PGR29-LG.md` (신규)

모든 파일이 PLAN.md의 `owns` 범위 내에 정확히 포함됩니다.

---

## 6. 2절 검증 (attempt 2: 회계 시험 날짜 보정)

### 6.1 작업 내역
1. `tests/pg/w4_f_journal.test.ts`:
   - `it.each` 목록에 `'not-yet-valid'` 케이스 추가.
   - 시험 전 `SELECT valid_from FROM app.account WHERE id=$1`로 기존 값 조회 후 `UPDATE app.account SET valid_from=($1::date + 1)` 적용.
   - 단언 검증(400 이상 500 미만 및 counts 불변 확인) 후 원래 `valid_from`으로 롤백.
2. `tests/pg/fixtures/seed.ts`:
   - 계정 valid_from의 `CURRENT_DATE` 3곳을 `'2020-01-01'`로 교체하여 전표일('2026-11-09')보다 선행하도록 보정.

### 6.2 관련 PG 시험 실행 결과 원문
명령: `npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_5_flow.test.ts tests/pg/w4_f_journal.test.ts`

```
 RUN  v4.1.12 A:/lanes/pgr29-lg

 Test Files  2 passed (2)
      Tests  16 passed (16)
   Start at  10:27:07
   Duration  6.06s (transform 586ms, setup 0ms, import 1.42s, tests 3.59s, environment 0ms)
```
- exit code: 0

### 6.3 tsc 타입 검사
명령: `npx tsc --noEmit`
- 오류 없음 (exit code: 0)

### 6.4 line-guard 검증
명령: `node scripts/harness/line-guard.mjs`
```
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- exit code: 0
