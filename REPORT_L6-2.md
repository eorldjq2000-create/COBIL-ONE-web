# L6-2 작업 완료 보고서 (REPORT_L6-2.md)

## 1. 개요
- **작업 계약**: `A:/안티그래비티/코빌원/MY-DB-l6-2/PLAN.md` (L6-2 미지정 출하 정리 + 자동 차감 확인·정정)
- **실행 주체**: Antigravity CLI (`agy`)
- **검증 결과**: 모든 게이트 통과 (exit code: 0)

---

## 2. 수정 및 생성 파일 목록 (owns 대조)

모든 파일은 `owns` 목록 내에 엄격히 한정되며, 파일당 200줄 이하 제한(`line-guard.mjs`) 및 무(無)BOM 규격을 준수합니다.

| 파일 경로 | 작업 구분 | 라인 수 | 200줄 이하 |
|---|---|---|---|
| `src/lib/inventory/lots/lotGuard.ts` | 수정 (1줄) | 193 | PASS |
| `src/lib/inventory/lots/lotGuard.autoopen.test.ts` | 신규 생성 | 89 | PASS |
| `src/lib/inventory/lots/unassignedPlan.ts` | 신규 생성 | 106 | PASS |
| `src/lib/inventory/lots/unassignedPlan.test.ts` | 신규 생성 | 135 | PASS |
| `src/services/inventory/lotUnassignedList.ts` | 신규 생성 | 88 | PASS |
| `src/services/inventory/lotUnassignedList.test.ts` | 신규 생성 | 164 | PASS |
| `src/services/inventory/lotUnassignedAssign.ts` | 신규 생성 | 163 | PASS |
| `src/services/inventory/lotUnassignedAssign.test.ts` | 신규 생성 | 198 | PASS |
| `src/services/inventory/lotUnassignedClose.ts` | 신규 생성 | 140 | PASS |
| `src/services/inventory/lotUnassignedClose.test.ts` | 신규 생성 | 155 | PASS |
| `src/services/inventory/lotAutoOut.ts` | 신규 생성 | 188 | PASS |
| `src/services/inventory/lotAutoOut.test.ts` | 신규 생성 | 199 | PASS |
| `src/app/api/inventory/lots/unassigned/route.ts` | 신규 생성 | 40 | PASS |
| `src/app/api/inventory/lots/unassigned/route.test.ts` | 신규 생성 | 95 | PASS |
| `src/app/api/inventory/lots/unassigned/[movementId]/assign/route.ts` | 신규 생성 | 64 | PASS |
| `src/app/api/inventory/lots/unassigned/[movementId]/assign/route.test.ts` | 신규 생성 | 110 | PASS |
| `src/app/api/inventory/lots/unassigned/[movementId]/close/route.ts` | 신규 생성 | 53 | PASS |
| `src/app/api/inventory/lots/unassigned/[movementId]/close/route.test.ts` | 신규 생성 | 110 | PASS |
| `src/app/api/inventory/lots/auto-out/[movementId]/confirm/route.ts` | 신규 생성 | 30 | PASS |
| `src/app/api/inventory/lots/auto-out/[movementId]/confirm/route.test.ts` | 신규 생성 | 86 | PASS |
| `src/app/api/inventory/lots/auto-out/correct/route.ts` | 신규 생성 | 39 | PASS |
| `src/app/api/inventory/lots/auto-out/correct/route.test.ts` | 신규 생성 | 112 | PASS |
| `REPORT_L6-2.md` | 신규 생성 | - | PASS |

---

## 3. lotGuard.ts 변경 내역 (`git diff -U0 HEAD -- src/lib/inventory/lots/lotGuard.ts`)

```diff
diff --git a/src/lib/inventory/lots/lotGuard.ts b/src/lib/inventory/lots/lotGuard.ts
index 65c5bd47..96062dcd 100644
--- a/src/lib/inventory/lots/lotGuard.ts
+++ b/src/lib/inventory/lots/lotGuard.ts
@@ -156 +156 @@ export function resolveLotWrite(input: ResolveLotWriteInput) {
-      autoConsumes.push({ lot_id: cand.lot.id, lot_number: cand.lot.lot_number, qty: take, open_qty: curRem - take });
+      autoConsumes.push({ lot_id: cand.lot.id, lot_number: cand.lot.lot_number, qty: take, open_qty: take });
```
- 변경 줄 수: 2줄 (1줄 삭제, 1줄 추가) $\le 2$ (기준 통과)

---

## 4. 항목별 구현 및 검증 결과

1. **`lotGuard.ts` 결함 1줄 수정 & `lotGuard.autoopen.test.ts`**:
   - `open_qty: curRem - take` → `open_qty: take`로 수정하여 최초 차감 시 차감 전량이 미확인 수량으로 잡히도록 정상화.
   - 단일 LOT 차감(10 중 3 차감 시 `open_qty === 3`), 복수 LOT 차감(각각 `open_qty === qty`) 검증 통과. 기존 테스트 무파괴 확인.
2. **`unassignedPlan.ts` (순수 함수) & `unassignedPlan.test.ts`**:
   - `normalizePicks`: 길이(1~20), 키 제약({lot_id, qty}), 정수 양수, 중복 lot_id 방지(D19: `LOT_DUP_IN_LINE`) 구현.
   - `allocateToShipmentItems`: 불변성 유지, warehouse_id/inventory_item_id 일치 줄만 순차 소진 배정, 잔량 불일치 시 `SHIPMENT_LINE_MISMATCH` 409 발생.
   - 9개 유닛 테스트 전체 통과.
3. **`lotUnassignedList.ts` (서비스) & `lotUnassignedList.test.ts`**:
   - `open`/`closed` 상태 및 `month`(`YYYY-MM`) 필터링, 지점 격리(`filterByScope`), `at` 내림차순 정렬 및 500건 슬라이스(`truncated` 플래그).
   - 영업 권한 부재 시 고객 정보 마스킹(`maskClientForViewer`), 타 회사 격리. 7개 유닛 테스트 통과.
4. **`lotUnassignedAssign.ts` (서비스) & `lotUnassignedAssign.test.ts`**:
   - `runLotWork` 내 단일 트랜잭션 원자적 실행: 멱등성 키(`readMoveKey`), 이동 기록 검증, 지점 접근(`canSeeDoc`), `readLotGuardCtxInTx`.
   - `applyLotOnlyInTx`(`RETRO_OUT`), 식품 차단(`LOT_FOOD_NO_RETRO`), 출하 문서 `items` 원자적 갱신, 원 이동 기록 `open_qty` 차감 및 `unresolved` 전환, 월 통계 `retro_qty` 가산, 감사 로그(`INVENTORY_LOT_RETRO_ASSIGN`).
   - 6개 종합 테스트(경계, 동시 실행 경합, 멱등 충돌 등) 통과.
5. **`lotUnassignedClose.ts` (서비스) & `lotUnassignedClose.test.ts`**:
   - 마스터/관리자 전용(일반 직원 403 `LOT_PERMISSION_DENIED`).
   - 품목/LOT 잔량 변경 없이 원 기록 `unresolved: false, open_qty: 0`, 신규 `UNKNOWN_CLOSE` 이동 기록 생성, 월 통계 `unknown_closed_qty` 가산.
   - 5개 유닛 테스트 통과.
6. **`lotAutoOut.ts` (서비스) & `lotAutoOut.test.ts`**:
   - `confirmAutoOut`: 모든 `consumes[].open_qty = 0`, `unresolved: false`, 이미 종결 시 쓰기 0 멱등 반환.
   - `correctAutoOut`: `from_lot === to_lot` 400 차단, `applyLotOnlyInTx`(`AUTO_OUT_FIX`), 닫힌 LOT(`is_open: false`)도 `tx.get`으로 직접 읽어 `lotCtx` 보강, 항목 잔량 차감 및 전량 해결 시 `unresolved: false`, 감사 로그.
   - 5개 유닛 테스트 통과.
7. **Next.js API 라우트 5개 및 라우트 테스트 5개**:
   - `GET /api/inventory/lots/unassigned`: `authorizeLotRead` (V), 쿼리 strict 검증.
   - `POST /api/inventory/lots/unassigned/[movementId]/assign`: `authorizeLotWork('W')`, 본문 8KB 제한, Zod strict.
   - `POST /api/inventory/lots/unassigned/[movementId]/close`: `authorizeLotWork('M')`, 사유 1~200자 strict.
   - `POST /api/inventory/lots/auto-out/[movementId]/confirm`: `authorizeLotWork('W')`.
   - `POST /api/inventory/lots/auto-out/correct`: `authorizeLotWork('W')`, Zod strict.
   - 각 라우트별 권한(401, 403), 잘못된 ID(400), 미허용 본문 키(400) 에러 및 200 성공 규격 전수 검증 통과.

---

## 5. 검증 파이프라인 (verify) 실행 결과

### 실행 명령:
```bash
node scripts/harness/error-leak-guard.mjs && \
node scripts/harness/kst-guard.mjs && \
npx tsc --noEmit -p . && \
npx eslint --max-warnings 0 src/lib/inventory/lots src/services/inventory src/app/api/inventory/lots && \
npx vitest run src/lib/inventory src/services/inventory src/app/api/inventory/lots src/lib/logistics/executeShipment && \
node scripts/harness/line-guard.mjs && \
test "$(git diff -U0 HEAD -- '*.test.ts' | grep -cE '^-.*expect\(')" = 0 && \
test "$(git diff -U0 HEAD -- src/lib/inventory/lots/lotGuard.ts | grep -cE '^[-+][^-+]')" -le 2 && \
test "$(grep -rcE "typeof [A-Za-z_.]+ === 'function'" src/services/inventory/lotUnassigned*.ts src/services/inventory/lotAutoOut.ts src/lib/inventory/lots/unassignedPlan.ts | grep -vc ':0$')" = 0
```

### verify 실행 출력 (끝 10줄):
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l6-2


 Test Files  106 passed (106)
      Tests  640 passed (640)
   Start at  18:22:12
   Duration  10.60s (transform 10.24s, setup 0ms, import 81.28s, tests 7.18s, environment 21ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
=== ALL VERIFY GATES PASSED ===
```
**Exit Code**: 0

---

## 6. 처리하지 못한 항목
- 없음 (계약 명시 전 항목 100% 완료)

---

## 7. 범위 밖이라 고치지 않은 발견 사항 (클로드 확인 필요)
1. **월 통계 `auto_out_qty` 집계 부재**:
   - `LotMonthStats`의 `retro_qty`, `unknown_closed_qty`는 본 계약에서 정상 반영되었으나, `auto_out_qty`를 누적하는 코드는 가드/출하 생성부에 아직 부재합니다. 계약 지침에 따라 본 배치에서는 임의로 추가하지 않았으며 추후 L6-3(월 리포트) 또는 가드 개편 시 다루어야 합니다.
2. **자동 차감 확인 목록 API 부재**:
   - UI 화면(L8)에서 자동 차감 미해결 건들을 목록화할 백엔드 라우트가 아직 정의되어 있지 않습니다 (`readUnresolvedAutoOutsByWarehouse`는 내부 함수로만 존재). L8 화면 연동 전 소계약으로 API 엔드포인트 마련이 권장됩니다.
3. **출하 문서 `items[]` 전체 갱신에 따른 동시성 경합**:
   - Firestore 트랜잭션 내부에서 읽고 쓰므로 충돌 시 재시도되나, 송장 번호 입력이나 배송 완료 등 출하 문서의 다른 필드를 동시에 수정하는 외부 작업과 경합이 발생할 수 있습니다.
