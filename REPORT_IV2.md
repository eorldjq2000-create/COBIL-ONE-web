# REPORT_IV2

## 1. 경로별 변경 내역

| 경로 | 대상 파일 | 주요 변경 사항 |
|---|---|---|
| 일반 입출고 | `src/app/api/inventory/transactions/route.ts` | 복붙 `calculateStatus` 제거, `buildStockChange` 공용 헬퍼 연결 (`itemPatch` 상태 갱신, `txPatch` 재고 알람 트랜잭션 기록), 트랜잭션 추가 get 없음 |
| 재고 조정 | `src/app/api/inventory/stock-adjust/route.ts` | 복붙 `calculateStatus` 제거, `buildStockChange` 공용 헬퍼 연결 (`itemPatch`, `txPatch`), 단가 없는 입출고로 `moving_average_cost` 미변경 |
| 바코드 입출고 | `src/app/api/warehouse/barcode/route.ts` | 복붙 `calculateStatus` 제거, `buildStockChange` 공용 헬퍼 연결 (`itemPatch`, `txPatch`), 194줄 유지(200줄 래칫 준수) |
| 알람 처리 | `src/app/api/inventory/alarms/route.ts` | 대상 ID 배열 엄격 검증(비배열·빈배열·비문자열 400), 500건 초과 배치 한도 400 방어, company_code 인증 토큰 추출만 허용 |

## 2. 테스트 항목

- `src/app/api/inventory/stockAlarm.iv2.test.ts`:
  1. `1. transactions: 10 → 출고 1 (안전재고 10) → 알람 기록 (LOW_STOCK, is_read: false)`
  2. `2. transactions: 9 → 출고 1 (이미 부족) → 알람 없음`
  3. `3. transactions: 12 → 출고 12 → 품절 메시지 알람`
  4. `4. transactions: 입고 → 알람 없음 및 moving_average_cost 키 없음`
  5. `5. transactions: safety_stock 문자열 "5" → 5 기준 알람 발생`
  6. `6. transactions: 권한 거부 / 수량 오류 / 멱등키 재호출 → 쓰기 0회`
  7. `7. stock-adjust: 10 → OUT 1 → 알람 기록 & StrictTx(읽기 전 쓰기 검증)`
  8. `8. stock-adjust: IN 5 → 알람 없음 및 moving_average_cost 키 없음`
  9. `9. barcode: 10 → subtract 1 → 알람 기록 & StrictTx`
  10. `10. barcode: add 5 → 알람 없음 및 moving_average_cost 키 없음`

- `src/app/api/inventory/alarms/route.test.ts`:
  1. `인증 없음 → 401 및 쓰기 0회`
  2. `읽음 1건 (alarmId 문자열) → is_read: true 업데이트 1회`
  3. `닫기 (alarmId 문자열) → is_alarm: false 업데이트 1회`
  4. `전체 정리 (alarms 배열) → is_alarm: false, is_read: true 일괄 업데이트`
  5. `ID 배열이 null인 경우 → 400 및 쓰기 0회`
  6. `ID 배열이 빈 배열([])인 경우 → 400 및 쓰기 0회`
  7. `ID 배열에 숫자가 포함된 경우 → 400 및 쓰기 0회`
  8. `501건 초과 요청 시 → 400 및 쓰기 0회 (배치 한도)`

## 3. verify 실행 결과 (끝 10줄)

```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-iv2


 Test Files  34 passed (34)
      Tests  204 passed (204)
   Start at  23:17:56
   Duration  12.61s (transform 4.26s, setup 0ms, import 128.46s, tests 3.97s, environment 7ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- Exit Code: 0
