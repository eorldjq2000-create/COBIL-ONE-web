# REPORT_SER-2: 출하·반품 시리얼 연결·조회 API·백필

## 1. 개요 및 계약 이행
- **계약 ID**: SER-2 (`docs/plans/MODULES/SER-2.md`)
- **목표**:
  - 시리얼 관리 품목 출하 시 시리얼 필수 검증 (409 `SERIALS_REQUIRED`).
  - 출하 확정 및 영업 반품 시 시리얼 대장 상태 전이 (`SHIPPED` / `RETURNED` / `IN`).
  - 시리얼 목록/상세 조회 API 및 master 전용 멱등 백필 API 구현.
- **수정/생성 파일 (owns 기준)**:
  - `src/services/inventory/serials/shipmentSerials.ts` (신규)
  - `src/services/inventory/serials/returnSerials.ts` (신규)
  - `src/services/inventory/serials/backfillSerials.ts` (신규)
  - `src/app/api/inventory/serials/route.ts` (신규)
  - `src/app/api/inventory/serials/[item]/[serial]/route.ts` (신규)
  - `src/app/api/inventory/serials/backfill/route.ts` (신규)
  - `src/app/api/logistics/shipments/[id]/confirm/confirmLotBody.ts` (수정)
  - `src/app/api/logistics/shipments/[id]/confirm/route.ts` (수정)
  - `src/app/api/logistics/shipments/route.ts` (수정)
  - `src/app/api/sales/returns/route.ts` (수정)
  - `src/services/inventory/serials/shipmentSerials.test.ts` (신규)
  - `src/services/inventory/serials/returnSerials.test.ts` (신규)
  - `src/app/api/inventory/serials/route.test.ts` (신규)
  - `src/app/api/inventory/serials/backfill/route.test.ts` (신규)

## 2. 세부 구현 사항
1. **출하 시리얼 필수 가드 및 생애주기 전이**:
   - `isSerialItem`: 품목의 `serial_tracking`, `is_serial_managed`, `serial_managed` 플래그 확인.
   - 시리얼 관리 품목 출하 시 시리얼 미입력 또는 수량 불일치 시 409 `SERIALS_REQUIRED` 반환.
   - 비관리 품목은 시리얼 없이도 정상 출하 진행.
   - 재고가 아니거나 `IN` 상태가 아닌 시리얼 출하 시 409 `SERIAL_NOT_IN_STOCK` 거절.
   - 정상 출하 시 대장에 `status: 'SHIPPED'`, 출하 ID, 거래처, 보증기간(출하일 + 품목 보증개월) 원자적 반영 및 기존 경로 동시 `OUT` 갱신.
2. **반품 시리얼 상태 전이**:
   - 반품 처리 시 전달된 시리얼들을 `RETURNED` 상태로 전이하고 타임라인 이벤트 기록.
   - `restock: true`인 경우 대장 `IN` 복구 및 창고 하위 컬렉션 상태 복구.
3. **시리얼 조회 API**:
   - `GET /api/inventory/serials`: `q`(시리얼·품목·거래처), `status`, `item`, 지점 스코프 격리 필터 지원.
   - `GET /api/inventory/serials/[item]/[serial]`: 단일 시리얼의 상세 속성 및 전체 생애주기 이벤트 타임라인 반환.
4. **마스터 백필 API**:
   - `POST /api/inventory/serials/backfill`: `master` 권한 검증. 기존 하위 `Lists/*/Items/*/Serials` 문서를 스캔하여 `SerialLedger`에 없는 항목만 멱등 생성.

## 3. 검증 결과
- `npx vitest run src/app/api/logistics/shipments`: 22개 파일 130개 테스트 통과.
- `npx vitest run src/app/api/sales/returns`: 4개 파일 22개 테스트 통과.
- `npx vitest run src/services/inventory/serials src/app/api/inventory/serials`: 4개 파일 12개 테스트 통과.
- `node scripts/harness/line-guard.mjs`: 모든 파일 199줄 이하 통과.
- `node scripts/harness/error-leak-guard.mjs`: route.ts 내 error.message 노출 0건 증가.
