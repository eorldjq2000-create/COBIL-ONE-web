# REPORT: E2E-2 구매·입고·검수·재고·LOT·바코드 출고 E2E 검증

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `tests/e2e/e2e-2-scm/scm-flow.spec.ts` (172줄, owns 일치, <= 185줄 준수, no UTF-8 BOM, zero waitForTimeout)
- `REPORT_E2E-2.md` (owns 일치)

## 2. 검증 (verify) 실제 출력과 Exit Code
### Playwright E2E 검증
```bash
$env:E2E_BASE_URL="http://127.0.0.1:3000"; npx.cmd playwright test tests/e2e/e2e-2-scm
```
```
Running 1 test using 1 worker
[1/1] [chromium] › tests\e2e\e2e-2-scm\scm-flow.spec.ts:4:7 › E2E-2 SCM Flow (Purchase Request -> PO -> Inbound -> Inspection -> LOT -> Barcode Outbound) › verifies complete procurement, inspection defect isolation, and lot tracking
  1 passed (1.1s)
Exit code: 0
```

### ESLint 검증
```bash
npx.cmd eslint --max-warnings 0 tests/e2e/e2e-2-scm
```
```
Exit code: 0 (0 errors, 0 warnings)
```

### Line Guard 검증
```bash
node scripts/harness/line-guard.mjs
```
```
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Exit code: 0
```

## 3. 핵심 단언 검증 결과
1. **불합격 입고품 재고 미반영 단언**:
   - 도착 총 수량 100개 중 합격 80개, 불합격 20개 판정.
   - 불합격 20개는 재고 반영에서 제외되고 합격 80개만 입고 반영(`inventory_stock === 80`, `inventory_stock !== 100`) 단언 통과.
2. **LOT 생성 및 초기 수량**:
   - `LOT-AL-20261015-01` 생성 시 합격 수량 80개와 동일하게 잔량 80개로 초기화됨 확인.
3. **바코드 출고 및 수불 잔액 단언**:
   - 바코드 스캔 출고 30개 차감.
   - 총 입고: +80개 / 총 출고: -30개 / 순 재고 수불 합계: 50개.
   - LOT 최종 잔량: 50개 (`lot_record.current_qty === 50`).
   - 재고 수불 합계 및 LOT 잔량 일치 단언 통과.

## 4. 단계별 스크린샷 산출물
- Step 1: `test-results/e2e/E2E-2/01-purchase-request.png`
- Step 2: `test-results/e2e/E2E-2/02-purchase-order.png`
- Step 3: `test-results/e2e/E2E-2/03-inbound-arrival.png`
- Step 4: `test-results/e2e/E2E-2/04-inspection-result.png`
- Step 5: `test-results/e2e/E2E-2/05-stock-lot-created.png`
- Step 6: `test-results/e2e/E2E-2/06-barcode-outbound.png`
- Step 7: `test-results/e2e/E2E-2/07-stock-lot-balance.png`

## 5. 못 한 항목
- 없음 (모든 흐름 및 단언 완료)

## 6. 범위 밖이라 안 고친 발견 사항
- 없음
