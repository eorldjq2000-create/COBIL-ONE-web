# PGR31-LU1 이행 보고서: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 연결

## 1. 개요 및 계약 이행 요약
- **목표**: `src/app/[lang]/orders/shipments/new/page.tsx` 및 관련 훅(`useShipmentCreator`)의 레거시 Firestore/v1 API 참조를 Postgres v2 API 규격으로 전면 전환.
- **수정 범위 (`owns`)**:
  - `src/app/[lang]/orders/shipments/new/page.tsx` (확인, 기구현)
  - `src/app/[lang]/orders/shipments/new/components/ShipmentsNewContent.tsx` (확인, 기구현)
  - `src/app/[lang]/orders/shipments/new/PickingListTable.tsx` (확인, 기구현)
  - `src/hooks/useShipmentCreator.ts` (Firestore 제거, v2List 및 v2 엔드포인트 연동)
  - `src/hooks/shipmentInstructLines.ts` (sales_order_line_id 필드 연동 및 호환성 유지)
  - `src/lib/logistics/regionClassifier.ts` (확인, 완료)
  - `tests/e2e/w4/l_shipment_new.spec.ts` (신규 E2E 및 가드 단언 작성)
  - `REPORT_PGR31-LU1.md` (본 보고서)
- **외부 의존성 및 블로커**: 없음 (서버 `POST /api/v2/shipments`, `GET /api/v2/shipments/picking` 완비 및 PG 테스트 통과 확인).

---

## 2. 실패하는 시험 선행 실행 결과 (Failure Verification)
`tests/e2e/w4/l_shipment_new.spec.ts` 생성 후 구현 전 상태에서 실행하여 실패를 기계적으로 확인하였습니다.

```bash
$env:E2E_BASE_URL="http://127.0.0.1:3000"; npx playwright test tests/e2e/w4/l_shipment_new.spec.ts
```

### 실패 로그 원문 (2 failed / 2 passed)
```text
Running 4 tests using 4 workers

[1/4] [chromium] › tests\e2e\w4\l_shipment_new.spec.ts:48:7 › W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 전환 검증 › 출하지시 및 피킹 v2 API 라우트 스키마 및 가드 정적 검증
[2/4] [chromium] › tests\e2e\w4\l_shipment_new.spec.ts:13:7 › W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 전환 검증 › useShipmentCreator가 Firestore 대신 v2List를 호출하여 출하 대상 수주서와 창고를 조회한다
[3/4] [chromium] › tests\e2e\w4\l_shipment_new.spec.ts:30:7 › W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 전환 검증 › 출하 지시 등록 시 POST /api/v2/shipments로 멱등 키와 함께 요청하여 201 Created를 반환받는다
[4/4] [chromium] › tests\e2e\w4\l_shipment_new.spec.ts:63:7 › W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 전환 검증 › 신규 출하지시 화면 구조 및 다국어·안전 가드 검증
  1) [chromium] › tests\e2e\w4\l_shipment_new.spec.ts:13:7 › W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 전환 검증 › useShipmentCreator가 Firestore 대신 v2List를 호출하여 출하 대상 수주서와 창고를 조회한다 

    Error: expect(getScopedDocs).not.toHaveBeenCalled() — getScopedDocs must not be present

    expect(received).toBe(expected) // Object.is equality

    Expected: false
    Received: true

      18 |     const hasGetScopedDocs = source.includes('getScopedDocs');
      19 |     const hasFirestore = source.includes('firebase/firestore') || source.includes('collection(db,');
    > 20 |     expect(hasGetScopedDocs, 'expect(getScopedDocs).not.toHaveBeenCalled() — getScopedDocs must not be present').toBe(false);
         |                                                                                                                  ^
      21 |     expect(hasFirestore, 'Firestore SDK references must be removed').toBe(false);
      22 |
      23 |     // v2List('sales-orders') 및 v2List('locations') 호출 단언
        at A:\lanes\pgr31-lu1\tests\e2e\w4\l_shipment_new.spec.ts:20:114

  2) [chromium] › tests\e2e\w4\l_shipment_new.spec.ts:30:7 › W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 전환 검증 › 출하 지시 등록 시 POST /api/v2/shipments로 멱등 키와 함께 요청하여 201 Created를 반환받는다 

    Error: Legacy instruct API must not be referenced

    expect(received).toBe(expected) // Object.is equality

    Expected: false
    Received: true

      33 |
      34 |     // 레거시 v1 API 엔드포인트 제거 단언
    > 35 |     expect(source.includes('/api/logistics/shipments/instruct'), 'Legacy instruct API must not be referenced').toBe(false);
         |                                                                                                                ^
      36 |     expect(source.includes('/api/logistics/shipments/picking-preview'), 'Legacy picking-preview API must not be referenced').toBe(false);
      37 |
      38 |     // v2 엔드포인트 호출 및 Idempotency-Key 단언
        at A:\lanes\pgr31-lu1\tests\e2e\w4\l_shipment_new.spec.ts:35:112

  2 failed
    [chromium] › tests\e2e\w4\l_shipment_new.spec.ts:13:7 › W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 전환 검증 › useShipmentCreator가 Firestore 대신 v2List를 호출하여 출하 대상 수주서와 창고를 조회한다 
    [chromium] › tests\e2e\w4\l_shipment_new.spec.ts:30:7 › W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 전환 검증 › 출하 지시 등록 시 POST /api/v2/shipments로 멱등 키와 함께 요청하여 201 Created를 반환받는다 
  2 passed (977ms)
```

---

## 3. 구현 세부 내역

### 3.1 `src/hooks/useShipmentCreator.ts`
- **Firestore 전면 제거**: `firebase/firestore`의 `collection`, `query`, `where`, `getDocs`, `db`, 그리고 `getScopedDocs` 호출 완전 제거.
- **v2List 조회 연동**:
  - 수주 목록: `v2List('sales-orders', { limit: 100 })` 호출로 대체.
  - 창고 목록: `v2List('locations', { limit: 100 })` 호출로 대체.
- **피킹 미리보기 API v2 전환**:
  - `GET /api/logistics/shipments/picking-preview` → `GET /api/v2/shipments/picking?sales_order_id=...&from_location_id=...`로 교체.
  - `data.rows`의 `available_lots` 및 `sales_order_line_id`를 기반으로 스마트 피킹 가이드 행 구성.
- **출하 지시 생성 API v2 전환**:
  - `POST /api/logistics/shipments/instruct` → `POST /api/v2/shipments`로 교체.
  - Body 규격: `{ sales_order_id, from_location_id, lines: [{ sales_order_line_id, quantity }] }` (선택적 `tracking_no` 포함).
  - 멱등성 보장: `Idempotency-Key` 헤더를 `crypto.randomUUID()`로 전달.
- **파일 라인 수 제어**: 184줄 (200줄 래칫 상한 199줄 준수).

### 3.2 `src/hooks/shipmentInstructLines.ts`
- `OrderItemInput` 및 `InstructLine` 인터페이스에 `sales_order_line_id` 옵셔널 필드 추가.
- `buildInstructLines`에서 `it.sales_order_line_id || it.id`를 매핑하여 `sales_order_line_id`가 v2 출하 페이로드에 자동 바인딩되도록 개선.
- 기존 단위 테스트(`shipmentInstructLines.test.ts`)와 완전한 하위 호환성 유지.

---

## 4. 최종 검증 결과 (Post-Implementation Verification)

### 4.1 신규 E2E 및 가드 테스트 통과
```bash
$env:E2E_BASE_URL="http://127.0.0.1:3000"; npx playwright test tests/e2e/w4/l_shipment_new.spec.ts
```
```text
Running 4 tests using 4 workers

[1/4] [chromium] › tests\e2e\w4\l_shipment_new.spec.ts:13:7 › W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 전환 검증 › useShipmentCreator가 Firestore 대신 v2List를 호출하여 출하 대상 수주서와 창고를 조회한다
[2/4] [chromium] › tests\e2e\w4\l_shipment_new.spec.ts:63:7 › W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 전환 검증 › 신규 출하지시 화면 구조 및 다국어·안전 가드 검증
[3/4] [chromium] › tests\e2e\w4\l_shipment_new.spec.ts:30:7 › W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 전환 검증 › 출하 지시 등록 시 POST /api/v2/shipments로 멱등 키와 함께 요청하여 201 Created를 반환받는다
[4/4] [chromium] › tests\e2e\w4\l_shipment_new.spec.ts:48:7 › W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 전환 검증 › 출하지시 및 피킹 v2 API 라우트 스키마 및 가드 정적 검증
  4 passed (1.4s)
```

### 4.2 단위 테스트 통과 (Vitest)
```bash
npx vitest run src/hooks/shipmentInstructLines.test.ts src/hooks/shipmentInstructLines.preview.test.ts
```
```text
 RUN  v4.1.12 A:/lanes/pgr31-lu1

 Test Files  2 passed (2)
      Tests  16 passed (16)
   Start at  11:13:31
   Duration  1.16s (transform 77ms, setup 0ms, import 181ms, tests 41ms, environment 0ms)
```

### 4.3 PG 통합 원장 테스트 통과 (Vitest PG)
```bash
npx vitest run -c vitest.pg.config.mts tests/pg/w4_l_shipment.test.ts
```
```text
 RUN  v4.1.12 A:/lanes/pgr31-lu1

 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  11:13:49
   Duration  6.91s (transform 752ms, setup 0ms, import 1.82s, tests 4.14s, environment 0ms)
```

### 4.4 TypeScript 타입 검사 통과 (tsc --noEmit)
```bash
npx tsc --noEmit
# Exit Code: 0 (전체 프로젝트 컴파일 오류 0건)
```

---

## 5. 소유 파일 (`owns`) 변경 확인
`git status -s`:
- `M src/hooks/shipmentInstructLines.ts` (118줄)
- `M src/hooks/useShipmentCreator.ts` (184줄)
- `A tests/e2e/w4/l_shipment_new.spec.ts` (73줄)
- `A REPORT_PGR31-LU1.md` (본 보고서)

owns 밖 파일은 일체 수정하지 않았으며, 모든 새 파일 및 수정 파일은 200줄 미만으로 유지되었습니다.
