# REPORT_L0w — LOT 가드를 공통 재고 쓰기 함수에 연결

## 1. 수정 파일 목록 (owns 대조)

| 파일 | owns 일치 | 변경 내용 요약 |
|---|---|---|
| `src/lib/inventory/applyStockChange.ts` | O | 선택 인자(`lotPurpose`, `lotPlan`, `lotCtx`, `actor`, `approval`, `lotRef`, `overrideReason`, `refDate`, `nowMs`) 추가, 비LOT 동작 바이트 단위 동일 유지, LOT 품목 가드 판정(`resolveLotWrite`), 거부 시 쓰기 0회 throw, `lot_assigned_qty` 병합, 버퍼 누적(`lot:{lotId}`), 비공개 `writeLotChangesInTx`(`is_food`, `kst_date`, `approval` 기록) |
| `src/lib/inventory/lots/lotWrite.ts` | O | 모듈 경계 플레이스홀더 (L0w 범위) |
| `src/lib/inventory/lots/lotGuardCtx.ts` | O | `readLotGuardCtxInTx` 구현 (`InventoryLots` 열린 V2/레거시 LOT 문서 쿼리). Attempt 2: `typeof d.data === 'function'` 대체 경로 제거 및 항상 `d.data()` 호출 |
| `src/lib/inventory/lots/lotMismatch.ts` | O | `markLotMismatchInTx` (별도 트랜잭션 불일치 조건부 표시) 및 `withLotMismatchMark` 래퍼 구현. Attempt 2: `typeof itemSnap.data === 'function'` 대체 경로 제거 및 항상 `itemSnap.data()` 호출 |
| `src/lib/inventory/lots/lotMismatch.test.ts` | O | `lotMismatch` 단위 시험 (5개 테스트 통과, mock `data()` 함수 제공) |
| `src/lib/inventory/applyStockChange.lot.test.ts` | O | `applyStockChangeInTx` LOT 동작 단위 시험 (5개 테스트 통과) |
| `src/lib/inventory/applyStockChange.callers.test.ts` | O | 호출처 22곳 전수 고정 시험, 부분 객체 리터럴 검증, `lot_remaining_qty` 격리 검증, `lot_counter_mismatch: false` 0곳 단언 (6개 테스트 통과) |
| `src/lib/logistics/executeShipment.parts.ts` | O | 121행 `applyStockChangeInTx` 호출 시 전체 `whData` 스냅샷 전달 (부분 객체 리터럴 제거) |
| `src/services/inventory/excelImportCommit.ts` | O | `ExistingInventoryItem`에 LOT 필드(`lot_tracked`, `is_food`, `lot_assigned_qty`, `lot_counter_mismatch`) 추가 및 LOT 품목 음수 행 시 `LOT_EXCEL_NEGATIVE` 에러 처리 |
| `src/app/api/inventory/excel-import/route.ts` | O | Firestore 스냅샷에서 `ExistingInventoryItem`의 LOT 필드 추출 전달 |
| `src/lib/apiErrorResponse.ts` | O | `LotGuardError`(또는 `status` 400~499) 발생 시 원래 `status` 및 `code` 유지하여 409 통과 |
| `REPORT_L0w.md` | O | 본 보고서 |

모든 수정 파일이 `owns` 범위 내에 정확히 일치합니다.

---

## 2. 감소 경로 라우트 catch 분석 표 (설계 413행 요구 — 읽기만, 고치지 않음)

| # | 호출처 (파일:행) | 경로명 | catch 블록 형태 | `apiError` / 4xx 통과 여부 | 향후 계획 (배선) |
|---|---|---|---|---|---|
| 2 | `src/app/api/inventory/stock-adjust/route.ts:166` | 재고 조정 (IN/OUT) | `QcHoldInsufficientError`(409), `NOT_FOUND`(404), `NEGATIVE_OVERRIDE_FORBIDDEN`(403), `REASON_REQUIRED`(400), `INSUFFICIENT_STOCK`(400) 분기 후 `return apiError(error, ..., 500)` | **통과 (apiError)** — `LotGuardError` 409 정상 응답 | L0b-1에서 `lotCtx`·`lots` 배선 예정 |
| 3 | `src/app/api/inventory/transactions/route.ts:196` | 직접 입출고·수량 설정 | `QcHoldInsufficientError`(409), `NEGATIVE_OVERRIDE_FORBIDDEN`(403), `REASON_REQUIRED`(400), `INSUFFICIENT_STOCK`(400), `404`, `400` 분기 후 `return NextResponse.json(..., { status: 500 })` | **미통과 (하드코딩 500)** — `apiError` 또는 4xx 분기 부재 | L0b-1에서 본문 검증 분리 및 `apiError` 연결 예정 |
| 4 | `src/app/api/production/complete/route.ts:101` (caller of `executeProductionComplete.ts:93`) | 생산 투입 | 내부 try-catch에서 `ALREADY_PROCESSED`(200), `ALREADY_COMPLETED`(409), `VALIDATION_ERROR`(400) 외 `throw err` → 외부 catch에서 `return apiError(error)` | **통과 (apiError)** — `LotGuardError` 409 정상 응답 | L0b-2에서 `lotCtx`·`material_lots` 배선 예정 |
| 9 | `src/app/api/warehouse/barcode/route.ts:195` | 바코드 빼기 | `QcHoldInsufficientError`(409), `NEGATIVE_OVERRIDE_FORBIDDEN`(403), `REASON_REQUIRED`(400), `INSUFFICIENT_STOCK`(400), `404` 분기 후 `return NextResponse.json(..., { status: 500 })` | **미통과 (하드코딩 500)** — `apiError` 또는 4xx 분기 부재 | L0b-1에서 `apiError` 연결 예정 (2줄 이내) |
| 12 | `src/app/api/warehouse/branch-transfer/route.ts:179` | 지점 이동 출발 | `QcHoldInsufficientError`(409), 부족/미존재(400) 분기 후 `return apiError(error)` | **통과 (apiError)** — `LotGuardError` 409 정상 응답 | L0b-2에서 배선 예정 |
| 13 | `src/lib/logistics/executeShipment.parts.ts:121` (called via `src/app/api/logistics/shipments/route.ts:145` & `confirm/route.ts:125`) | 판매 출하 | `shipments/route.ts`: `status >= 400 && status < 500` 직접 통과 + `apiError`<br>`confirm/route.ts`: `status >= 400 && status < 500` 직접 통과 + `apiError` | **통과 (4xx 분기 & apiError)** — `LotGuardError` 409 정상 응답 | L4에서 `lotPlan`·`lotCtx` 배선 예정 |
| 17 | `src/services/inventory/itemUpdate.ts:181` (called via `src/app/api/inventory/items/route.ts:178`) | 품목 직접 수정(수량) | `PUT` 핸들러 catch에서 `typeof status === 'number' && status < 500` 분기 통과 | **통과 (4xx 직접 통과)** — `LotGuardError` 409 정상 응답 | L0b-1에서 배선 예정 |
| 19 | `src/services/scm/scm-actions/inventory-audits.ts:62` (called via `src/app/api/scm/route.ts:140`) | 재고 실사 | `src/app/api/scm/route.ts` catch에서 `rawStatus >= 400 && rawStatus < 500` 직접 통과 + `apiError` | **통과 (4xx 분기 & apiError)** — `LotGuardError` 409 정상 응답 | L0b-2에서 배선 예정 |
| 20 | `src/services/scm/scm-actions/quality.ts:144` (called via `src/app/api/scm/route.ts:140`) | 구매 반품 | `src/app/api/scm/route.ts` catch에서 `rawStatus >= 400 && rawStatus < 500` 직접 통과 + `apiError` | **통과 (4xx 분기 & apiError)** — `LotGuardError` 409 정상 응답 | L0b-2에서 배선 예정 |

---

## 3. verify 실제 출력 및 exit code

실행 명령:
```bash
node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/inventory src/lib/apiErrorResponse.ts src/lib/logistics/executeShipment.parts.ts src/services/inventory/excelImportCommit.ts src/app/api/inventory/excel-import/route.ts && npx vitest run src/lib/inventory src/lib/logistics src/services/inventory src/app/api/inventory src/app/api/warehouse src/app/api/production src/services/scm src/services/sales src/lib/apiErrorResponse && node scripts/harness/line-guard.mjs
```

Exit code: `0`

출력 끝 10줄:
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l0w


 Test Files  192 passed (192)
      Tests  1059 passed (1059)
   Start at  00:09:29
   Duration  17.17s (transform 9.58s, setup 0ms, import 145.68s, tests 9.22s, environment 35ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 4. 처리하지 못한 항목
- 없음 (모든 요구사항 완료)

---

## 5. 작업 중 발견했으나 고치지 않은 것 (범위 밖)
- `src/lib/inventory/capacityGuard.ts:43,63`: `typeof whSnap.data === 'function'`, `typeof d.data === 'function'` 패턴이 존재하나, CAP1 커밋(`61bbb339`) 기존 코드이며 본 계약 `owns` 범위 밖이므로 `owns` 절대 경계 원칙에 따라 수정하지 않고 보고함. 본 계약 대상인 `src/lib/inventory/lots/` 내의 2곳(`lotGuardCtx.ts:33`, `lotMismatch.ts:37`)은 `typeof ... === 'function'` 분기가 완전히 제거됨.
- `src/app/api/inventory/transactions/route.ts`: catch 블록에서 4xx 검사 없이 500을 하드코딩 반환 중이나, 본 계약에서는 감소 경로 라우트 수정을 금지하고 있으므로 L0b-1에서 수정하도록 남겨둠.
- `src/app/api/warehouse/barcode/route.ts`: catch 블록에서 4xx 검사 없이 500을 하드코딩 반환 중이나, 동일하게 L0b-1에서 수정하도록 남겨둠.
- `src/lib/inventory/lots/lotWrite.ts`: `applyStockChange.ts`가 191줄로 200줄 기준선(<= 200)을 충족하여 분리가 불필요했으므로 파일 분리 없이 플레이스홀더 상태로 유지.
