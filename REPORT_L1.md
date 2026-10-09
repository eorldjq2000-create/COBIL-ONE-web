# REPORT — L1: LOT 나머지 순수 함수

## 1. 개요
- **목적**: L1 순수 함수 및 단위 테스트 구현 (입고 LOT 입력 검증 `validateLotInputs`, 출고 LOT 추천 `suggestFefo`, 판매 출하 판정 `planLotOut`, LOT 문서 ID `lotDocId`, 월 집계 `summarizeLotMonth`)
- **원칙 준수**: Firestore, Date.now(), new Date(), process.env, typeof fn 직접 사용 차단 (순수 함수 정규식 검사 통과), 파일당 200줄 이하 (line-guard 통과), owns 파일만 생성.

---

## 2. 판매 출하 LOT 판정 표 (0~10단계) 구현 대응
| 단계 | 판정 조건 | 반환/오류 코드 | planLotOut 대응 내용 |
|---|---|---|---|
| **0단계** | 카운터 불일치 및 열린 LOT 200개 상한 | 409 `LOT_OPEN_LIMIT` / `LOT_COUNTER_MISMATCH` | `lotCtx.truncated` 또는 `lotCtx.lots.length > 200` 검사, `item.lot_counter_mismatch === true` 또는 `sigma !== item.lot_assigned_qty` 검사 |
| **1단계** | 식품 + 옛 LOT 남음 (`lot_legacy_open > 0`) | 409 `LOT_LEGACY_MIGRATION_REQUIRED` | `u` 수량과 무관하게(전량 지정 시에도) D5 및 §14 1차-2 지적에 따라 즉시 차단 |
| **2단계** | 고른 LOT 유효성 (다른 창고·품목·옛 LOT, 또는 합산 수량 > 잔량) | 409 `LOT_INVALID` / `LOT_SHORT` | 창고/품목/V2 스키마 검증 및 잔량 초과 검사 |
| **3단계** | 고른 LOT 보류·검사 대기, 또는 잔량 - hold_qty 초과 | 409 `LOT_HELD` | `quality_status === 'HELD'`, `'PENDING_INSPECTION'` 및 가용 잔량 검사 |
| **4단계** | 고른 LOT 소비기한 지남·기한 없음 + 품목 `is_food` | 409 `LOT_EXPIRED_FOOD` | 식품은 기한 없음도 만료 취급, M 권한 및 사유가 있어도 해제 불가 차단 |
| **5단계** | 고른 LOT 소비기한 지남 + 비식품 + 사유 없음 또는 비관리자 | 409 `LOT_EXPIRED_OVERRIDE_REQUIRED` | 비식품 만료 LOT은 `master`/`admin` 역할 및 `lot_override_reason` 존재 시에만 통과 |
| **6단계** | 미지정 u > 미지정 재고 (Q - A) (D4) | 409 `LOT_ASSIGN_REQUIRED` / `LOT_NONE_SELECTABLE` | 남은 정상 LOT이 전혀 없으면 `LOT_NONE_SELECTABLE`, 있으면 최소 배정 수량 안내 |
| **7단계** | 식품 + u > 0 | 409 `LOT_FOOD_UNASSIGNED_BLOCKED` | 식품은 정책 및 ack 무관 미지정 출하 절대 불가 |
| **8단계** | 비식품 + u > 0 + 정책 BLOCK | 409 `LOT_UNASSIGNED_BLOCKED` | 회사 창고 정책 `BLOCK` 적용 |
| **9단계** | 비식품 + u > 0 + `lot_ack_unassigned` 누락 | 409 `LOT_UNASSIGNED_ACK_REQUIRED` | 비식품 미지정 출하 확인 누락 차단 |
| **10단계** | 모든 판정 통과 | 쓰기 계획 `{ ok: true, step: 10, lotPlan }` | `lotPlan: { consumes, unassigned_qty }` 반환 |

---

## 3. 수정 및 생성 파일 목록 (`owns` 대조)
- [x] `src/lib/inventory/lots/validateLotInputs.ts`
- [x] `src/lib/inventory/lots/validateLotInputs.test.ts`
- [x] `src/lib/inventory/lots/suggestFefo.ts`
- [x] `src/lib/inventory/lots/suggestFefo.test.ts`
- [x] `src/lib/inventory/lots/planLotOut.ts`
- [x] `src/lib/inventory/lots/planLotOut.test.ts`
- [x] `src/lib/inventory/lots/lotDocId.ts`
- [x] `src/lib/inventory/lots/lotDocId.test.ts`
- [x] `src/lib/inventory/lots/summarizeLotMonth.ts`
- [x] `src/lib/inventory/lots/summarizeLotMonth.test.ts`
- [x] `REPORT_L1.md`

`owns` 외 수정 파일 없음 (기존 파일 수정 0건).

---

## 4. 검증 결과 (`verify` 실행 출력 끝 10줄)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l1


 Test Files  12 passed (12)
      Tests  89 passed (89)
   Start at  02:05:01
   Duration  3.21s (transform 5.10s, setup 0ms, import 7.59s, tests 136ms, environment 2ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```
- exit code: `0`
- kst-guard: `PASS`
- error-leak-guard: `PASS`
- tsc --noEmit -p .: `PASS`
- eslint --max-warnings 0 src/lib/inventory/lots: `PASS`
- vitest (src/lib/inventory/lots): `12 passed (12), 89 passed (89)`
- line-guard: `PASS` (기준선 28 유지)
- 순수 함수 정규식 검사: `OK`
