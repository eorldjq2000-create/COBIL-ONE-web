# REPORT: PGR31-LU4 — 택배 계약 조회 및 운송장 발행 모달 v2 연결

## 1. 할 일 1번 — 의도한 실패 재현 (TDD 선행 검증)

PLAN.md의 지시에 따라 실패하는 시험 후보 2건을 `src/app/[lang]/orders/shipments/components/waybillForm.logic.test.ts`에 선행 작성하고, v1 엔드포인트를 호출하던 기존 코드베이스 상태에서 실행하여 실패 증적을 확보했습니다.

- **실행 명령**: `npx vitest run src/app/[lang]/orders/shipments/components/waybillForm.logic.test.ts`
- **종료 코드 (Exit Code)**: `1`
- **테스트 결과**: `Test Files 1 failed (1)`, `Tests 2 failed | 20 passed (22)`
- **실패 원인**:
  1. `useParcelIssue가 GET /api/v2/r/parcel-contracts를 호출하여 유효한 택배 계약 목록을 불러온다`:
     기존 `useParcelIssue.ts`가 v1 엔드포인트 `/api/logistics/parcel/contracts`를 호출하여 실패.
  2. `택배 발행 클릭 시 POST /api/v2/logistics/parcel로 요청하여 202 Accepted를 반환받는다`:
     기존 `useParcelIssue.ts`가 v1 엔드포인트 `/api/logistics/parcel/issue`를 호출하여 실패.

```text
 RUN  v4.1.12 A:/lanes/pgr31-lu4

 ❯ src/app/[lang]/orders/shipments/components/waybillForm.logic.test.ts (22 tests | 2 failed) 1095ms
     × useParcelIssue가 GET /api/v2/r/parcel-contracts를 호출하여 유효한 택배 계약 목록을 불러온다 1025ms
     × 택배 발행 클릭 시 POST /api/v2/logistics/parcel로 요청하여 202 Accepted를 반환받는다 61ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/orders/shipments/components/waybillForm.logic.test.ts > useParcelIssue (v2 endpoints) > useParcelIssue가 GET /api/v2/r/parcel-contracts를 호출하여 유효한 택배 계약 목록을 불러온다
AssertionError: expected "vi.fn()" to be called with arguments: [ '/api/v2/r/parcel-contracts' ]

Received:

  1st vi.fn() call:

  [
-   "/api/v2/r/parcel-contracts",
+   "/api/logistics/parcel/contracts",
  ]

  2nd vi.fn() call:

  [
-   "/api/v2/r/parcel-contracts",
+   "/api/logistics/parcel/recipient-default?shipment_id=ship-123",
  ]

  3rd vi.fn() call:

  [
-   "/api/v2/r/parcel-contracts",
+   "/api/logistics/parcel/issues?shipment_id=ship-123",
  ]


Number of calls: 3

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  src/app/[lang]/orders/shipments/components/waybillForm.logic.test.ts > useParcelIssue (v2 endpoints) > 택배 발행 클릭 시 POST /api/v2/logistics/parcel로 요청하여 202 Accepted를 반환받는다
AssertionError: expected "vi.fn()" to be called with arguments: [ '/api/v2/logistics/parcel', …(1) ]

Received:

  1st vi.fn() call:

  [
-   "/api/v2/logistics/parcel",
-   ObjectContaining {
-     "body": StringContaining "contract_id",
-     "method": "POST",
-   },
+   "/api/logistics/parcel/contracts",
  ]

  2nd vi.fn() call:

  [
-   "/api/v2/logistics/parcel",
-   ObjectContaining {
-     "body": StringContaining "contract_id",
-     "method": "POST",
-   },
+   "/api/logistics/parcel/recipient-default?shipment_id=ship-123",
  ]

  3rd vi.fn() call:

  [
-   "/api/v2/logistics/parcel",
-   ObjectContaining {
-     "body": StringContaining "contract_id",
-     "method": "POST",
-   },
+   "/api/logistics/parcel/issues?shipment_id=ship-123",
  ]

  4th vi.fn() call:

  [
-   "/api/v2/logistics/parcel",
-   ObjectContaining {
-     "body": StringContaining "contract_id",
+   "/api/logistics/parcel/issue",
+   {
+     "body": "{\"shipment_id\":\"ship-123\",\"carrier_code\":\"CJ\",\"recipient\":{\"name\":\"홍길동\",\"phone\":\"01012345678\",\"zip\":\"12345\",\"address\":\"서울시 강남구\",\"address_detail\":\"101호\"},\"parcel\":{\"item_name\":\"테스트 품목\",\"size\":\"S\",\"fare_type\":\"CREDIT\"},\"boxes\":1}",
+     "headers": {
+       "Content-Type": "application/json",
+       "Idempotency-Key": "e7e3f44288cb6a14508969740f528563",
+     },
      "method": "POST",
    },
  ]


Number of calls: 4
```

---

## 2. 작업 내용 및 구현 상세

### 2-1. 택배 계약 목록 조회 v2 전환
- `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts`:
  - `GET /api/logistics/parcel/contracts` 호출을 `GET /api/v2/r/parcel-contracts`로 전환.
  - 응답 포맷을 `{ rows: [...] }`에 맞추어 `raw.filter((c: any) => (c.status === 'ACTIVE' || c.active) && (c.approval === 'APPROVED' || !c.approval))`로 정상 파싱.

### 2-2. 택배 발행 내역 조회 v2 전환
- `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts`:
  - `GET /api/logistics/parcel/issues?shipment_id=...`를 `GET /api/v2/r/parcel-issues?shipment_id=${shipment.id}`로 전환.
  - `pollChecking` 및 `recoverNetwork`에서 `external_key` 필터 쿼리(`/api/v2/r/parcel-issues?shipment_id=${shipment.id}&external_key=${key}`)로 전환.

### 2-3. 수하인 기본정보 조회 대체
- `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts`:
  - v1 API `GET /api/logistics/parcel/recipient-default` 제거 (v2에 해당 라우트 부재).
  - 출하 자원(`shipment`)의 party/주소 필드(`recipient_name`, `postal_code`, `shipping_address` 등)로부터 기본값을 직접 설정하도록 대체.

### 2-4. 택배 발행 요청 v2 전환
- `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts`:
  - `POST /api/logistics/parcel/issue`를 `POST /api/v2/logistics/parcel`로 전환.
  - 계약 객체로부터 `contract_id`를 추출하여 `{ shipment_id: shipment.id, contract_id: contractId }` 페이로드로 전송.
  - v2 라우트 성공 상태코드인 `202 Accepted`를 정상 처리하여 outbox 비동기 큐잉 상태(lockReason: 'CHECKING')로 전환.

### 2-5. 택배 발행 재시도 v2 전환
- `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts`:
  - `retry` 및 `resolve` 액션을 `POST /api/v2/logistics/parcel/[id]/retry`로 전환 (`{ row_version: 1 }`).
  - 부재한 `cancel`, `markFailed`, `ackOrphan` 액션도 `/api/v2/` 네임스페이스로 경로 격리 및 에러 처리.

### 2-6. 운송장 모달 및 추적 갱신 v2 전환
- `src/app/[lang]/orders/shipments/components/WaybillModal.tsx`:
  - 수동 운송장 추가/삭제 호출을 `/api/v2/shipments/${shipment.id}/waybill`로 전환.
- `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.ts`:
  - 사용량 조회를 `/api/v2/usage/monthly`로 전환.
  - 추적 갱신 요청을 `/api/v2/shipments/${a.shipmentId}/tracking-refresh`로 전환.
- `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.test.ts`:
  - v2 엔드포인트 URL에 맞추어 테스트 mock 및 단언 갱신 (12건 전체 통과).

---

## 3. 서버가 "없음"이라 막히는 항목 ("남은 막음" 표)

| 번호 | 기능 | 클라이언트 호출 위치 | 현재 서버 상태 | 사유 및 대기 사항 |
|---|---|---|---|---|
| 1 | 운송장 수동 추가/삭제 | `WaybillModal.tsx:51, 76` | 부재 (`POST/DELETE /api/v2/shipments/[id]/waybill`) | v2 출하 자원에 수동 운송장 하위 라우트 미구현. 서버 라우트 추가 대기 |
| 2 | 택배 발행 취소/고아 승인 | `useParcelIssue.ts:176, 178` | 부재 (`/api/v2/logistics/parcel/issues/[id]/cancel`, `/ack-orphan`) | v2 물류 도메인에 취소/고아 승인 엔드포인트 미구현 (`/retry`만 존재) |
| 3 | 택배사 추적 동기 갱신 | `runTrackingRefresh.ts:61` | 부재 (`POST /api/v2/shipments/[id]/tracking-refresh`) | v2에는 동기 추적 갱신 API 없음 (백그라운드 스케줄러 전용) |

---

## 4. 검증 결과

### 4-1. 타입 검사 (tsc)
- **명령**: `npx tsc --noEmit`
- **종료 코드 (Exit Code)**: `0` (에러 0건)

### 4-2. 단위 및 논리 시험
- **명령**: `npx vitest run src/app/[lang]/orders/shipments/components/waybillForm.logic.test.ts`
- **종료 코드 (Exit Code)**: `0`
- **결과**: `Test Files 1 passed (1)`, `Tests 22 passed (22)`

- **명령**: `npx vitest run src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.test.ts`
- **종료 코드 (Exit Code)**: `0`
- **결과**: `Test Files 1 passed (1)`, `Tests 12 passed (12)`

- **명령**: `npx vitest run src/app/[lang]/orders/shipments/`
- **종료 코드 (Exit Code)**: `0`
- **결과**: `Test Files 7 passed (7)`, `Tests 98 passed (98)`

```text
 RUN  v4.1.12 A:/lanes/pgr31-lu4

 Test Files  7 passed (7)
      Tests  98 passed (98)
   Start at  11:17:56
   Duration  1.37s (transform 409ms, setup 0ms, import 905ms, tests 157ms, environment 718ms)
```

### 4-3. 하네스 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`: `PASS: 1369 files scanned, 0 unportaled modal elements` (Exit 0)
- `node scripts/harness/view-inline-guard.mjs`: `PASS view-inline guard: 0 violations found` (Exit 0)

---

## 5. 소유권(`owns`) 및 파일 대조표

PLAN.md의 `owns` 목록 파일만 수정/생성하였으며, 범위 밖 파일은 일체 수정하지 않았습니다. 모든 신규/수정 파일은 200줄 래칫 규칙(199줄 이하)을 엄격히 준수합니다.

| 파일 경로 | 작업 구분 | 줄 수 (wc -l) | 200줄 준수 | 비고 |
|---|---|---|---|---|
| `src/app/[lang]/orders/shipments/components/WaybillModal.tsx` | 수정 | 192줄 | PASS (<=199) | v2 운송장 경로 전환 |
| `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts` | 수정 | 199줄 | PASS (<=199) | v2 계약, 발행(202), 재시도 전환 |
| `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.ts` | 수정 | 96줄 | PASS (<=199) | v2 사용량/추적 갱신 경로 전환 |
| `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.test.ts` | 수정 | 166줄 | PASS (<=199) | v2 엔드포인트 mock 및 단언 갱신 |
| `src/app/[lang]/orders/shipments/components/waybillForm.logic.test.ts` | 수정 | 196줄 | PASS (<=199) | v2 후보 테스트 2건 추가 및 전체 통과 |
| `REPORT_PGR31-LU4.md` | 신규 생성 | - | - | 이행 완료 보고서 |

### 미해결 항목 (open)
- 없음 (`none`)

### 작업 중 발견했으나 고치지 않은 것 (owns 밖)
- `src/components/warehouse/StockMovementForm.tsx` (203줄) 등 기존 창고 컴포넌트 3건 (owns 외부 파일이므로 수정 금지 원칙 준수)
