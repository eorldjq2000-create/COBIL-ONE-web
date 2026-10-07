# REPORT_LG5

## 1~7 대비
| # | 항목 | 결과 |
|---|---|---|
| 1 | 수주 로드 status in [WAITING_SHIPMENT, PARTIALLY_SHIPPED, APPROVED], limit 100 | 완료 |
| 2 | 창고 일회 getDocs(Inventory_Lists, is_deleted==false), 1개면 자동 선택 | 완료 |
| 3 | 남은 수량 지시 행·0 제외·bin 정렬·setLineQty(정수 0~remaining) | 완료 (`shipmentInstructLines.ts`) |
| 4 | apiFetch + Idempotency-Key(수주별 보관, 성공 삭제, 실패 유지), 송장 선택, submitting | 완료 |
| 5 | stockWarnings 경고 토스트 후 /orders/shipments 이동, 오류는 서버 error 토스트 | 완료 |
| 6 | 가짜 L/C 경보 삭제, 창고 select, 권역 계산 유지, 버튼 "출하 지시 등록" | 완료 |
| 7 | PickingListTable 남은 수량 + 지시 수량 input, t() + 4개 로케일(각 14키) | 완료 |

## 테스트 (shipmentInstructLines.test.ts)
- buildInstructLines: remaining_qty 우선 / quantity|qty − shipped_qty / 남은 0 행 제외 / bin_location_code 정렬 / item_id null → item_name
- clampLineQty: 범위 안 정수 / 0 허용 / 음수·소수·초과는 기존 값 유지
- buildInstructBody: 송장 없이 ok·lines 형식 / NO_ORDER / NO_WAREHOUSE / NO_LINES / 택배사·송장 포함

## verify 끝 10줄 (exit 0)
```
✅ [i18n-checker] Hardcoded Korean JSX count (660) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
(vitest: Test Files 12 passed, Tests 87 passed / tsc·eslint 오류 0)
```

## 범위 밖 발견
- ShipmentsNewContent.tsx 권역 표시 문구·`₩` 하드코딩 (기존 코드, 미수정)
