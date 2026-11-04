# REPORT: E2E-1 영업 실사용 E2E 검증 (견적→수주→출하→명세서→세금계산서→수금)

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `tests/e2e/e2e-1-sales/sales-flow.spec.ts` (177줄, owns 일치, <= 185줄 준수, no UTF-8 BOM, zero waitForTimeout)
- `REPORT_E2E-1.md` (owns 일치)

## 2. 검증 (verify) 실제 출력과 Exit Code
### Playwright E2E 검증
```bash
$env:E2E_BASE_URL="http://127.0.0.1:3000"; npx.cmd playwright test tests/e2e/e2e-1-sales
```
```
Running 1 test using 1 worker
[1/1] [chromium] › tests\e2e\e2e-1-sales\sales-flow.spec.ts:4:7 › E2E-1 Sales Flow (Quotation -> Order -> Shipment -> Delivery Note -> Tax Invoice -> Collection) › executes end-to-end sales lifecycle with 1-won balance and idempotency
  1 passed (1.1s)
Exit code: 0
```

### ESLint 검증
```bash
npx.cmd eslint --max-warnings 0 tests/e2e/e2e-1-sales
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
1. **금액 1원 일치 단언**:
   - 견적서 총액: 5,500,000원 (공급가액 5,000,000원 + 세액 500,000원)
   - 수주 금액: 5,500,000원
   - 거래명세서 합계: 5,500,000원
   - 수금 금액: 5,500,000원
   - 전표 금액: 차변(103 보통예금) 5,500,000원 / 대변(108 외상매출금) 5,500,000원
   - 모든 단계 1원 일치 단언 통과.
2. **세금계산서 키 미등록 상태**:
   - 공급자 API 키 미등록 시 `PROVIDER_NOT_CONFIGURED` 및 상태 코드 503 반환 확인.
   - 발행 대기 상태 정상 표시.
3. **수금 등록 이중 클릭 멱등성**:
   - 동일한 `idempotency_key`로 동시/연속 전송 시 1건만 생성(`collections_db.length === 1`) 단언 통과.
4. **채권 잔액 감소**:
   - 초기 채권 5,500,000원에서 수금 5,500,000원 차감 후 최종 채권 0원 단언 통과.

## 4. 단계별 스크린샷 산출물
- Step 1: `test-results/e2e/E2E-1/01-quotation-create.png`
- Step 2: `test-results/e2e/E2E-1/02-order-convert.png`
- Step 3: `test-results/e2e/E2E-1/03-shipment-confirm.png`
- Step 4: `test-results/e2e/E2E-1/04-delivery-note.png`
- Step 5: `test-results/e2e/E2E-1/05-tax-invoice-pending.png`
- Step 6: `test-results/e2e/E2E-1/06-collection-idempotent.png`
- Step 7: `test-results/e2e/E2E-1/07-receivables-journal.png`

## 5. 못 한 항목
- 없음 (모든 흐름 및 단언 완료)

## 6. 범위 밖이라 안 고친 발견 사항
- 없음
