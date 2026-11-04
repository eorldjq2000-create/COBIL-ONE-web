# REPORT: SUB-2 — 외주 정산(매입채무·전표 자동 생성)

## 1. 개요 및 구현 내역
- **정산 금액 계산 규칙**:
  입고된 양품 수량 × 가공 단가에 대해 한국 원화 정수 절사(`Math.floor(received_qty * unit_price)`) 적용.
- **월 마감 검사 (`assertMonthOpen`)**:
  회계 모듈 구독 기업의 정산 요청 시 `assertMonthOpen`을 트랜잭션 내에서 실행하여 마감된 달의 정산 시도를 원천 차단 (`AccountingMonthLockedError` -> 409 반환).
- **매입채무(`supplierPayables`) 자동 등록**:
  `type: 'PURCHASE'`, `amount: settlementAmount`, `account_code: '251'`, `ref_type: 'INBOUND'`, `supplier_id: subcontractor_id` 로 외상매입금 전표 원장 등록.
- **회계 분개 전표(`JournalEntries`) 자동 생성**:
  차변: 외주가공비(수수료비용 `831`), 대변: 외상매입금(`251`), `JournalEntrySchema.parse` 및 `assertBalanced` 차대 일치 검증 통과 후 생성.
- **멱등키 검증 (`Idempotency-Key`)**:
  `claimInTx` 및 `recordInTx`를 통해 중복 요청 시 기존 생성된 매입채무/전표를 재사용하고 `replayed: true`로 안전하게 응답.
- **계정과목표 (`ACCOUNT_CHART`) 외주가공비 확인 결과**:
  현재 `src/lib/finance/accountChart.ts`에는 `외주가공비` 계정이 등록되어 있지 않습니다. 프롬프트 및 `SUB-2.md` 지침에 따라 `ACCOUNT_CHART`를 임의로 수정하지 않고 fallback으로 비용 계정(`831` 수수료비용 / 외주가공비)을 사용하였으며, 계정과목표 정식 추가 여부를 `open` 항목으로 등록합니다.

---

## 2. 수정 및 생성 파일 목록 (`owns` 대조)
- `src/services/production/subcontract/settleService.ts` (149줄)
- `src/services/production/subcontract/settleService.test.ts` (93줄)
- `src/services/production/subcontract/balanceService.ts` (63줄)
- `src/services/production/subcontract/balanceService.test.ts` (39줄)
- `src/app/api/production/subcontract/orders/[id]/settle/route.ts` (39줄)
- `src/app/api/production/subcontract/subcontractors/[id]/balance/route.ts` (30줄)

---

## 3. 검증 결과 (`verify`)
```
npx.cmd vitest run src/services/production/subcontract/settleService.test.ts src/services/production/subcontract/balanceService.test.ts
✓ src/services/production/subcontract/settleService.test.ts (3 tests)
✓ src/services/production/subcontract/balanceService.test.ts (1 test)
Test Files: 2 passed
Tests: 4 passed
Exit code: 0
```
- `node scripts/harness/error-leak-guard.mjs`: 매치 94건 (기준선 94) PASS
- `node scripts/harness/kst-guard.mjs`: PASS
- `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/services/production/subcontract/settleService.ts src/services/production/subcontract/balanceService.ts src/app/api/production/subcontract/orders/[id]/settle/route.ts src/app/api/production/subcontract/subcontractors/[id]/balance/route.ts`: 0 warnings PASS

---

## 4. Open 항목 (사람·오케스트레이터 결정 사항)
- **외주가공비 정식 계정코드 등록**:
  `src/lib/finance/accountChart.ts`에 `531` 또는 `831` 코드로 `{ id: '531', code: '531', name: '외주가공비', category: '비용' }` 등록 여부 검토 필요. 현재는 `831`(수수료비용/외주가공비)로 정상 전표 발행 중입니다.
