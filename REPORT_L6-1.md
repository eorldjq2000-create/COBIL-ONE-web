# REPORT L6-1: 기존 재고에 LOT 부여·LOT 잔량 조정·옛 LOT 이관 API

## 1. 항목별 결과
- **1. applyLotOnly.ts 보강**:
  - `ASSIGN` 경로에서 기존 `tx.update` 대신 새 LOT 문서 생성(`tx.set`) 및 기존 LOT 문서 패치(`lotPatches`) 분기 구현 완료
  - `buildLotMovementData` 헬퍼로 이동 기록 공통 기본 필드(`at`, `by`, `warehouse_id`, `inventory_item_id`, `month`, `year`) 자동 채움 구현 완료
  - `movementExtra`를 통한 추가 필드 주입 지원 완료
  - 라인 수: 수정 전 185줄 → 수정 후 190줄 (≤ 199줄 상한 준수)
- **2. validateLotInputs.ts 보강**:
  - `allowExpired` 옵션 추가: 과거 소비기한 번호 실물 등록 허용 완료 (기본값 `false`)
  - `skipQtyCheck` 옵션 추가: 입고 수량 0/미달 검증 우회 허용 완료 (기본값 `false`)
  - `isValidDateStr` 함수로 윤년 등 달력 유효성 엄격 검증 완료
  - 기존 줄 삭제 수: `applyLotOnly.ts` 5줄 + `validateLotInputs.ts` 6줄 = 총 11줄 삭제 (≤ 12줄 상한 준수)
- **3. 단위 테스트 보강**:
  - `src/lib/inventory/lots/applyLotOnly.l6.test.ts` (6개 테스트 통과, 128줄 ≤ 200줄)
  - `src/lib/inventory/lots/validateLotInputs.l6.test.ts` (6개 테스트 통과, 106줄 ≤ 200줄)
- **4. 공통 헬퍼 작성**:
  - `src/app/api/inventory/lots/_work.ts`: `authorizeLotWork`, `readJsonBody`, `lotWorkError` (90줄 ≤ 200줄)
  - `src/app/api/inventory/lots/_work.test.ts`: 8개 테스트 통과 (163줄 ≤ 200줄)
  - `src/services/inventory/lotWork.ts`: `requestHash`, `readMoveKey`, `writeMoveKey`, `loadItem`, `runLotWork`, `auditLot` (126줄 ≤ 200줄, `typeof ... === 'function'` 0건)
  - `src/services/inventory/lotWork.test.ts`: 5개 테스트 통과 (181줄 ≤ 200줄)
- **5. LOT 부여 서비스**:
  - `src/services/inventory/lotAssign.ts`: `assignStock` (145줄 ≤ 200줄, `typeof ... === 'function'` 0건)
  - `src/services/inventory/lotAssign.test.ts`: 7개 테스트 통과 (195줄 ≤ 200줄)
- **6. LOT 잔량 조정 서비스**:
  - `src/services/inventory/lotAdjust.ts`: `adjustLot` (93줄 ≤ 200줄, `typeof ... === 'function'` 0건)
  - `src/services/inventory/lotAdjust.test.ts`: 7개 테스트 통과 (182줄 ≤ 200줄)
- **7. 옛 LOT 이관 서비스**:
  - `src/services/inventory/lotMigrate.ts`: `migrateLot` (106줄 ≤ 200줄, `typeof ... === 'function'` 0건)
  - `src/services/inventory/lotMigrate.test.ts`: 7개 테스트 통과 (172줄 ≤ 200줄)
- **8. 라우트 3개**:
  - `POST /api/inventory/lots/assign-stock/route.ts` & `route.test.ts`: W 권한, zod `.strict()` (42줄 / 116줄)
  - `POST /api/inventory/lots/[lotId]/adjust/route.ts` & `route.test.ts`: M 권한, zod `.strict()` (42줄 / 113줄)
  - `POST /api/inventory/lots/[lotId]/migrate/route.ts` & `route.test.ts`: W 권한, zod `.strict()` (43줄 / 115줄)

## 2. 파일 메트릭 및 제약 검증
- **applyLotOnly.ts 줄 수**: 수정 전 185줄 → 수정 후 190줄 (≤ 199줄 통과)
- **기존 줄 삭제 수**: 11줄 (≤ 12줄 통과)
- **새/수정 파일 200줄 래칫**: 전 파일 ≤ 195줄로 200줄 상한 100% 준수
- **typeof function 금지**: 지정 5개 파일 내 `typeof ... === 'function'` 0건 검출

## 3. 클로드 검수 전달 사항
- `applyLotOnlyInTx` ASSIGN의 새 LOT 문서 생성 및 이동 기록 기본 필드 보강을 확정 반영했습니다.
- `MIGRATE`·`AUTO_OUT_FIX`·`RETRO_OUT`의 첫 실문서 실행은 클로드가 에뮬레이터 또는 실문서 흐름 1회로 확인할 항목입니다.

## 4. Verify 실행 결과 (끝 10줄)
```
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=85, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 85 (기준선 86)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l6-1

 Test Files  87 passed (87)
      Tests  547 passed (547)
   Start at  15:16:32
   Duration  7.56s (transform 6.42s, setup 0ms, import 56.59s, tests 6.08s, environment 14ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- Verify 전체 명령 종료 코드: **exit 0**

## 5. Attempt 2 결과 (결함 3건 수정 및 회귀 시험 보강)
- **1. 결함 A (소비기한 없는 비식품 옛 LOT 이관 시 500 방지)**:
  - `src/lib/inventory/lots/applyLotOnly.ts`: 소비기한이 입력에도 옛 LOT에도 없으면 `expiration_date: null`로 기록(undefined 방지)
- **2. 결함 B (부여로 만든 LOT 문서에 quantity 누락 방지)**:
  - `src/services/inventory/lotAssign.ts`: 새 LOT 문서 생성 시 `quantity: line.qty`, 기존 LOT 누적 시 `quantity: existingLot.quantity + line.qty` 반영
  - 기존 LOT에 `quantity` 필드가 누락되어 있으면 대체값 없이 409 `LOT_QUANTITY_MISSING` 차단
- **3. 결함 C (동일 idem_key 대상·작업 오인 방지)**:
  - `src/services/inventory/lotWork.ts`: `requestHash` 입력에 `op` 및 대상 식별자(`lotId` / `item_id`) 포함
  - 동일한 `idem_key`로 다른 대상 또는 다른 작업을 요청할 경우 409 `IDEMPOTENCY_CONFLICT`로 차단
- **4. 죽은 대체 값 제거**:
  - `lotAdjust.ts`: `updatedLot['lot_remaining_qty']` 없을 시 409 `LOT_UPDATE_FAILED`
  - `lotMigrate.ts`: `applyRes.patch.lot_legacy_open` 없을 시 409 `LOT_UPDATE_FAILED`
- **5. 회귀 시험 추가 (`src/services/inventory/l6-1.regress.test.ts`)**:
  - 5개 회귀 시나리오 작성 및 전체 통과 (엄격 tx 목 + undefined 쓰기 감지 + 없는 문서 update 감지)
- **6. Verify 실행 결과 (끝 10줄)**:
```
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=85, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 85 (기준선 86)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l6-1

 Test Files  88 passed (88)
      Tests  552 passed (552)
   Start at  17:49:34
   Duration  7.24s (transform 6.32s, setup 0ms, import 55.01s, tests 5.70s, environment 16ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- Verify 전체 명령 종료 코드: **exit 0**
