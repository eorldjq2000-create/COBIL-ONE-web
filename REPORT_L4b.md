# REPORT_L4b — LOT 출하 확정·지시 입구 + 줄별 LOT 선택 먼저 분배 + 시각 통일

## 1. 작업 개요 및 결과
- **출하 확정(`POST /api/logistics/shipments/[id]/confirm`)**:
  - 선택적 본문 `{lot_ack_unassigned?, lot_override_reason?, lots_override?}` 파싱 및 허용 키 엄격 검증 (빈 본문 `{}` 허용, 깨진 JSON/모르는 키 400).
  - 지시 문서의 lines에 `lots_override`를 item_key 단위로 덮어쓰고 `normalizeLotLines` 정규화 적용.
  - 요청 해시 `confirm:{id}:{sha256(정규화본문)}` 생성 및 트랜잭션 밖 빠른 경로(`SHIPPED` 상태)에서도 `assertConfirmHashMatch` 검증 (동일 본문 재요청 시 idempotent 통과, 다른 LOT 본문 재요청 시 409 `IDEMPOTENCY_BODY_MISMATCH` 및 쓰기 0, 옛 `confirm:{id}` 문서 하위 호환 통과).
  - `executeShipment` 호출 시 `lot` 옵션 및 계산된 requestHash 전달.
- **출하 지시(`POST /api/logistics/shipments/instruct`)**:
  - 요청 줄의 `lots` 형식을 `normalizeLotLines`로 검증 (오류 시 400).
  - LOT이 붙은 줄에만 `lots[{lot_id, qty}]` 및 창고 아이템 ID `inventory_item_id`를 부착하고, LOT이 없는 줄은 기존 형태 `{item_key, qty}` 그대로 보존.
  - 해시 계산 시 `computeShipmentLotRequestHash` 적용 (LOT이 없는 경우 기존 sha256 해시와 바이트 일치).
  - 200줄 제한 준수를 위해 헬퍼 모듈 `src/lib/logistics/shipmentInstructLots.ts`로 분리.
- **줄별 LOT 선택 우선 분배 보강(`splitLotPlanForUpdates`)**:
  - 1단계: 각 줄이 명시적으로 요청한 lots를 합산 계획의 consumes 안에서 해당 줄에 먼저 배정.
  - 2단계: 남은 consumes 분량을 줄 순서대로 빈 자리에 배정.
  - 3단계: `unassigned_i = d_i - Σconsumes_i` 및 전체 합계/불변식 완벽 보존.
  - L4a 재검증 케이스(3줄: L1:5 / 없음 / L1:1)에서 3번 줄에 L1:1이 올바르게 배정되고 2번 줄은 미지정(1개)으로 남음 확인.
- **출하 시각 통일(`executeShipment.ts`)**:
  - `nowMs = options.nowMs ?? Date.now()`로 일원화 및 옵션 타입 선언.
  - 출하 문서 `shipped_at`, 수주 문서 `shipped_at`, `assertMonthOpen` 월 잠금 검증 일자에 `new Date(nowMs)` 및 `toKstDateString(new Date(nowMs))` 적용.

## 2. 파일별 줄 수 (200줄 이하 전수 검증)
```
  150 src/app/api/logistics/shipments/[id]/confirm/route.ts
  161 src/app/api/logistics/shipments/[id]/confirm/route.lot.test.ts
  139 src/app/api/logistics/shipments/[id]/confirm/confirmLotBody.ts
  193 src/app/api/logistics/shipments/[id]/confirm/route.lot2.test.ts
  127 src/app/api/logistics/shipments/instruct/route.lot2.test.ts
  114 src/app/api/logistics/shipments/instruct/route.ts
  148 src/app/api/logistics/shipments/instruct/route.lot.test.ts
  179 src/lib/logistics/shipmentInstruct.ts
   31 src/lib/logistics/shipmentInstructLots.ts
  105 src/lib/inventory/lots/lotShipmentSplit.ts
   71 src/lib/inventory/lots/lotShipmentSplit.perline.test.ts
  174 src/lib/logistics/executeShipment.ts
  120 src/lib/logistics/executeShipment.nowms.test.ts
```

## 3. verify 실행 결과 (exit code: 0)
모든 게이트(error-leak-guard, kst-guard, tsc, eslint, vitest 120개 파일 804개 테스트, line-guard, golden diff, expect diff) 100% 통과:

```
=== Running L4b Verification Gates ===
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l4b

 Test Files  120 passed (120)
      Tests  804 passed (804)
   Start at  12:53:28
   Duration  10.93s (transform 10.99s, setup 0ms, import 85.40s, tests 5.17s, environment 28ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Golden diff check PASS: count = 0
Expect diff check PASS: count = 0
Confirm route lines check PASS: 150 <= 200
=== ALL VERIFY GATES PASSED (EXIT 0) ===
```

## 4. Attempt 2 보강 내역
1. **confirm/route.ts 역할 기본값 복원 및 모듈 분리**:
   - `const userCompanyCode = userData.company_code; const userRole = userData.role || 'user'; const userBranch = userData.branch || '';` 세 줄 원래 의미 복원 (null, 빈 문자열일 때 'user'로 정상 fallback).
   - 본문 파싱, 키 검사, `lots_override` 검증/병합 및 해시 계산을 새 파일 `confirmLotBody.ts`로 이관하여 route.ts 150줄로 여유 확보.
2. **lots_override 입력 검증 강화(`confirmLotBody.ts`)**:
   - `item_key`를 trim하지 않고 저장된 lines의 item_key와 엄격 일치 비교.
   - 저장 라인에 없는 item_key 또는 앞뒤 공백이 포함된 경우 400 `LOT_OVERRIDE_UNKNOWN_LINE` (쓰기 0).
   - 중복 item_key 지정 시 400 `LOT_OVERRIDE_DUP_LINE` (쓰기 0).
3. **instruct 라우트 검증 보강(`instruct/route.ts`)**:
   - 줄의 `lots`가 존재하면서 배열이 아닌 경우 400 `LOT_LINES_INVALID` (쓰기 0).
   - `lots: []` 빈 배열인 경우 LOT 없는 줄 형태(`{ item_key, qty }`) 그대로 유지.
4. **중복 방어 분기 제거 및 타입 안전성 확보**:
   - confirm/instruct 라우트의 예외 처리에서 `instanceof LotGuardError` 단일 분기로 정리.
   - `executeShipment.ts`에서 `ExecuteShipmentOptions` 인터페이스 모듈 보강으로 `nowMs?: number` 선언 및 `options.nowMs` 안전 참조.
5. **신규 테스트 완료**:
   - `route.lot2.test.ts`: role null/빈값 시 'user' 전달, lots_override 정상 경로(OUT L2 5, lot_summary assigned 5), 없는 품목/공백 품목/중복 품목 400, 트랜잭션 안 SHIPPED 비교(다른 해시 409, 같은 해시 200 idempotent).
   - `instruct/route.lot2.test.ts`: lots 비배열 400 LOT_LINES_INVALID, lots: [] 빈 배열 시 LOT 없는 줄 모양 유지.

## 5. 커밋 정보
- 1차 커밋: `f3d11220` (`feat(lot): L4b 출하 확정·지시 입구 LOT...`)
- 2차 커밋: `fix(lot): L4b-2 확정 라우트 역할 기본값 원복(구조분해 압축이 null·빈 역할을 그대로 넘기던 의미 변경)·LOT 덮어쓰기 없는 줄·공백·중복 400·지시 lots 배열 아님 400·중복 방어 분기 제거 + 정상 경로·트랜잭션 안 비교 시험`
