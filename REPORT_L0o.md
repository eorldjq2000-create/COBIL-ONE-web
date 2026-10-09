# REPORT L0o — LOT 전용 쓰기 applyLotOnlyInTx

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/inventory/lots/lotGuard.ts` (수정: `reconcileClearedPatch` 함수 추가, 190줄)
- `src/lib/inventory/lots/applyLotOnly.ts` (신규: `applyLotOnlyInTx` 함수 및 6종 op 내부 검증·쓰기 구현, 185줄)
- `src/lib/inventory/lots/applyLotOnly.test.ts` (신규: 7개 케이스 단위 테스트, 152줄)
- `REPORT_L0o.md` (신규: 본 보고서)

## 2. op 별 검증 결과
- `ASSIGN`: 식품 소비기한 빈칸 시 400 `FOOD_EXPIRY_REQUIRED` 거부, `A' > Q` 시 409 `LOT_ASSIGN_REQUIRED` 거부, 카운터 불일치 시 409 `LOT_COUNTER_MISMATCH` 거부, 성공 시 `lot_assigned_qty` 갱신 및 품목 update에 `quantity` 키 없음(0) 확인.
- `MIGRATE`: 이미 V2인 경우 409 `LOT_ALREADY_V2` 거부, 식품 기한 누락 시 400 `FOOD_EXPIRY_REQUIRED` 거부, 성공 시 V2 변환 및 `lot_legacy_open - 1` 반영, 품목 update에 `quantity` 키 없음 확인.
- `RETRO_OUT`: 식품 품목 409 `LOT_FOOD_NO_RETRO` 거부, 원 출하일 기준 만료 비식품 W 권한 409 `LOT_EXPIRED_OVERRIDE_REQUIRED` 거부, M 권한+사유 통과, 품목 update에 `quantity` 키 없음 및 movements에 `is_food: false` 확인.
- `ADJUST`: W 권한 403 `LOT_PERMISSION_DENIED` 거부, 만료/기한없는 식품 LOT 감소 409 `LOT_EXPIRED_FOOD` 거부, 증가로 `A' > Q` 시 409 `LOT_ASSIGN_REQUIRED` 거부, 보류 > 잔량 시 보류 축소 및 품목 `qc_hold_qty` 동시 차감 확인.
- `AUTO_OUT_FIX`: 식품 품목 400 `LOT_OP_INVALID` 거부, from 누락 409 `LOT_INVALID` 거부, `qty > open_qty` 시 409 `AUTO_OUT_FIX_OVER` 거부, to 만료/보류 W 권한 403 `LOT_PERMISSION_DENIED` 거부, `A = Q` 품목에서 A 불변으로 성공, 품목 update에 `quantity` 키 없음 확인.
- `RECONCILE`: W 권한 403 `LOT_PERMISSION_DENIED` 거부, 불일치 상태(`lot_counter_mismatch: true` 및 `sigma != A`)에서 통과하는 유일한 op 확인, 결과 `A' > Q` 시 409 `RECONCILE_INVALID` 거부, 만료 식품 감소 정정 초과 시 409 `RECONCILE_INVALID` 거부, 성공 시 `lot_counter_mismatch: false` (`...reconcileClearedPatch()`) 해제 및 품목 update에 `quantity` 키 없음 확인.
- `LOT_OP_INVALID`: op 누락, 알 수 없는 op, op별 허용되지 않은 인자 조합(ASSIGN+consumes, MIGRATE 옛LOT 누락 등) 전수 400 거부 및 쓰기 0회 단언 통과.

## 3. verify 실행 결과 (exit code 0)
```
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l0o
 Test Files  27 passed (27)
      Tests  191 passed (191)
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```
- exit code: 0

## 4. 미처리 항목
- 없음

## 5. 범위 밖 발견 사항
- 없음
