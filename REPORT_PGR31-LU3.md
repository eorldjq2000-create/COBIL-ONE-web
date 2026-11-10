# PGR31-LU3 이행 보고서: 출하 확정 및 시리얼 모달 v2 연결 (L-U3)

## 1. 개요 및 계약 이행 사실
- **Intent**: PGR31-LU3 — 조사 보고서의 `L-U3` 절을 그대로 이행: `orders/shipments`의 출하 확정 액션 및 시리얼 모달을 v2 엔드포인트(`POST /api/v2/shipments/[id]/confirm`)와 실제 연결하고 실패하는 시험부터 작성하여 검증.
- **소유권(`owns`) 준수**: PLAN.md에 정의된 `owns` 파일 외 수정 0건.
- **200줄 래칫 준수**: 모든 수정 파일 200줄 이하 (전체 파일 199줄 이하).
- **포그라운드 검증**: 모든 관련 시험 및 타입 검사, 모달/뷰 가드 포그라운드 실행 및 통과 완료.
- **BOM 방지**: UTF-8 without BOM 저장.

---

## 2. 데이터 출처 전환 대응표 (조사 보고서 D.1-L 대조)
| 화면 / 컴포넌트 | 이전 데이터 출처 | 신규 v2 데이터 체계 | 상태 |
| :--- | :--- | :--- | :---: |
| `ShipmentRowActions.tsx:51` | v1 API: `POST /api/logistics/shipments/${id}/confirm` | `POST /api/v2/shipments/[id]/confirm`<br>(`row_version`, `lines` 포함 페이로드) | 전환 완료 |
| `ShipmentRowActions.tsx:77` | v1 API: `POST /api/logistics/shipments/${id}/confirm`<br>(`serials_override`) | `POST /api/v2/shipments/[id]/confirm`<br>(`row_version`, `lines` 내 `serial_id` 매핑) | 전환 완료 |
| `ShipmentRowActions.tsx:51` | v1 API: `POST /api/logistics/shipments/${id}/deliver` | **없음** (v2는 기사 완료 토큰 전이만 존재) | 미전환 (L-S 서버 라우트 부재) |
| `ShipmentSerialModal.tsx:1` | 순수 모달 (시리얼 맵 구성 후 `onConfirm` 전달) | v2 라인 키/LOT 연계 매핑 지원 | 완료 |

---

## 3. 실패하는 시험 후보 (1단계 사전 검증 로그)

수정 전 `ShipmentRowActions`가 여전히 v1 API(`/api/logistics/shipments/...`)를 호출하고 `row_version` 및 `lines`를 전송하지 않는 상태에서 사전 시험을 실행하여 실패를 확인하였습니다.

### 실행 명령어
```bash
npx vitest run src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts
```

### 실패 로그 원문
```text
 RUN  v4.1.12 A:/lanes/pgr31-lu3

 ❯ src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts (14 tests | 1 failed) 1109ms
     × 출하 확정 실행 시 POST /api/v2/shipments/[id]/confirm으로 row_version과 라인 데이터를 전송한다 1022ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts > ShipmentRowActions v2 confirm > 출하 확정 실행 시 POST /api/v2/shipments/[id]/confirm으로 row_version과 라인 데이터를 전송한다
AssertionError: expected "vi.fn()" to be called with arguments: [ StringMatching{…}, …(1) ]

Received:

  1st vi.fn() call:

  [
-   StringMatching /\/api\/v2\/shipments\/[a-f0-9-]+\/confirm/,
-   ObjectContaining {
-     "body": StringContaining "row_version",
+   "/api/logistics/shipments/a1b2c3d4-e5f6-4a5b-8c9d-0e1f2a3b4c5d/confirm",
+   {
      "method": "POST",
    },
  ]

Number of calls: 1

 Test Files  1 failed (1)
      Tests  1 failed | 13 passed (14)
   Start at  11:26:50
   Duration  7.64s (transform 959ms, setup 0ms, import 2.45s, tests 1.11s, environment 3.34s)
```

---

## 4. 작업 내용 및 코드 정합

1. **`shipmentRowActions.logic.ts`**:
   - `buildConfirmPayload(shipment, serialsMap)` 함수 신설.
   - 출하 객체(`shipment`)의 `row_version`과 라인 목록(`lines`)을 v2 `confirmSchema` 규격(`ConfirmShipmentPayload`: `{ row_version: string, lines: ConfirmLinePayload[] }`)으로 변환.
   - `sales_order_line_id`, `quantity`, `reservation_id`, `lot_id`, `serial_id`를 정확하게 추출 및 매핑.
   - 시리얼 입력 모달로부터 받은 `serialsMap`을 각 라인의 `serial_id`로 연결 바인딩.

2. **`ShipmentRowActions.tsx`**:
   - 일반 출하 확정 버튼 클릭(`confirm`) 시:
     - `buildConfirmPayload(shipment)`를 생성하여 `POST /api/v2/shipments/[id]/confirm`으로 호출.
     - 라인이 비어있는 경우 `LEGACY_READY_NO_LINES_MSG` 토스트 출력 방어.
     - 서버에서 `SERIALS_REQUIRED` 응답 시 `ShipmentSerialModal` 오픈.
   - 시리얼 모달 확인(`handleConfirmWithSerials`) 시:
     - `buildConfirmPayload(shipment, serialsMap)`를 생성하여 `POST /api/v2/shipments/[id]/confirm`으로 호출.
     - 성공 시 모달 닫기 및 출하 확정 완료 토스트 출력.

3. **`ShipmentSerialModal.tsx`**:
   - v2 shipment lines 스키마(`sales_order_line_id`, `item_key`, `item_id`, `itemId`) 지원.
   - 품목명 표시 및 `lot_id`/`lot_no` 정보가 있을 시 LOT 라벨 렌더링 지원.
   - 모달 포탈(`ModalPortal`) 규격 준수.

4. **`shipmentRowActions.logic.test.ts`**:
   - 출하 확정 실행 시 `POST /api/v2/shipments/[id]/confirm`으로 `row_version`과 라인 데이터 전송 검증 테스트 추가.
   - `buildConfirmPayload`의 `serialsMap` 및 `lot_id` v2 라인 매핑 단위 테스트 추가.

---

## 5. 소유 파일 (`owns`) 목록 및 줄 수 검증 (200줄 래칫)
| 파일 경로 | 구분 | 줄 수 | 200줄 기준 (199줄 이하) |
| :--- | :---: | :---: | :---: |
| `src/app/[lang]/orders/shipments/components/ShipmentRowActions.tsx` | 수정 | 160줄 | PASS |
| `src/app/[lang]/orders/shipments/components/ShipmentSerialModal.tsx` | 수정 | 123줄 | PASS |
| `src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.ts` | 수정 | 74줄 | PASS |
| `src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts` | 수정 | 181줄 | PASS |
| `tests/pg/w4_l_shipment.test.ts` | 기존 | 183줄 | PASS |
| `REPORT_PGR31-LU3.md` | 신설 | 본 문서 | PASS |

모든 소유 파일이 199줄 이하로 200줄 래칫 기준을 철저히 충족합니다.

---

## 6. 서버 라우트 부재 항목 (남은 막음 보고)
| 화면 파일:줄 | 기다리는 기능 (서버) | 상태 및 이유 |
| :--- | :--- | :--- |
| `ShipmentRowActions.tsx:69` | `POST /api/v2/shipments/[id]/deliver` | **미전환**: v2에는 관리자/물류팀이 직접 화면에서 'DELIVERED(배송완료)' 상태로 강제 전이시키는 전용 엔드포인트가 없음. v2는 기사의 드라이버 배송완료 토큰 전이(`driverCompleteSchema`)만 존재하므로, 서버 L-S 측에 해당 라우트 신설이 선행되어야 함. |

---

## 7. 최종 검증 결과 (포그라운드 실행 로그)

### 1) TypeScript 타입 검사 (`npx tsc --noEmit`)
- 실행 명령: `npx tsc --noEmit`
- 결과: **exit code 0** (오류 0건)

### 2) 관련 Vitest 로직/컴포넌트 시험
- 실행 명령: `npx vitest run src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts`
- 결과: **exit code 0** (15 passed)
```text
 RUN  v4.1.12 A:/lanes/pgr31-lu3

 Test Files  1 passed (1)
      Tests  15 passed (15)
   Start at  11:28:37
   Duration  2.47s (transform 443ms, setup 0ms, import 986ms, tests 50ms, environment 1.20s)
```

### 3) 서버 PG 시험 (`tests/pg/w4_l_shipment.test.ts`)
- 실행 명령: `npx vitest run tests/pg/w4_l_shipment.test.ts -c vitest.pg.config.mts`
- 결과: **exit code 0** (8 passed)
```text
 RUN  v4.1.12 A:/lanes/pgr31-lu3

 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  11:30:37
   Duration  2.72s (transform 248ms, setup 0ms, import 522ms, tests 2.01s, environment 0ms)
```

### 4) 하네스 가드 스크립트 검증
- `node scripts/harness/modal-portal-guard.mjs`:
```text
[Modal Portal] PASS: 1369 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
```
- `node scripts/harness/view-inline-guard.mjs`:
```text
PASS view-inline guard: 0 violations found
```

### 5) 로컬 Postgres 127.0.0.1:5432 수신 확인
- 대상: `127.0.0.1:5432`
- 결과: `TcpTestSucceeded : True` (정상 수신 중)
