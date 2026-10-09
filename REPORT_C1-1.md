# REPORT C1-1 — 계약 단가 기간 잠금

## 1. 수정한 파일 목록 (owns 대조)
- `src/lib/sales/clientPrice.ts` (193줄 <= 200)
- `src/services/sales/priceList.ts` (196줄 <= 200)
- `src/app/api/sales/price-list/_auth.ts` (47줄 <= 200)
- `src/lib/sales/clientPrice.contractLock.test.ts` (181줄 <= 200)
- `src/services/sales/priceList.contractLock.test.ts` (178줄 <= 200)
- `REPORT_C1-1.md`

## 2. 항목별 결과
1. **clientPrice.ts**:
   - `PricePeriod` 인터페이스에 `contract_id?: string; contract_no?: string; resumed_by_contract?: string` 선택 필드 추가.
   - `applyPeriod` 시그니처 끝에 `opts?: { contractId?: string }` 선택 인자 추가 (기존 인자 순서 유지).
   - `editVersion` 대상 기간 수정 시 `contract_id`가 존재하고 `opts?.contractId !== current.contract_id`일 때 `ClientPriceError('CONTRACT_LOCKED', '계약으로 정해진 단가 기간은 계약 화면에서만 바꿀 수 있습니다.')` 예외 발생.
   - 새 기간 추가 시 기존 무기한 기간을 자동 종료(`autoClosedPeriod`)할 때 `openP.contract_id`가 존재하고 `opts?.contractId !== openP.contract_id`일 때 동일하게 `CONTRACT_LOCKED` 잠금 적용.
   - `contract_id`가 없는 기간은 기존과 동일하게 동작.
2. **priceList.ts deletePeriod**:
   - `deletePeriod` 메서드 끝에 `contractId?: string` 선택 인자 추가.
   - 대상 기간 `target`에 `contract_id`가 존재하고 `contractId !== target.contract_id`일 때 쓰기 전 `PriceListServiceError('CONTRACT_LOCKED', '계약으로 정해진 단가 기간은 계약 화면에서만 바꿀 수 있습니다.', 409)` 발생.
   - `priceList.ts` 내 `applyPeriod` 호출처 목록:
     * `PriceListService.save` (라인 99~101) — 일반 화면 저장 경로이므로 opts 미전달 상태 유지 (계약 단가 수정 시 자동으로 CONTRACT_LOCKED 잠금 적용).
3. **_auth.ts**:
   - `CODE_STATUS` 맵에 `CONTRACT_LOCKED: 409` 매핑 추가.
4. **새 테스트 작성 및 검증**:
   - `src/lib/sales/clientPrice.contractLock.test.ts`:
     * 계약 기간 수정 시 opts 없으면 CONTRACT_LOCKED 예외 발생 (PASS)
     * 같은 contractId로 수정 시 잠금 통과 (PASS)
     * 다른 contractId로 수정 시 잠금 에러 발생 (PASS)
     * 계약 기간 자동 종료 새 기간 추가 시 다른/없는 contractId면 잠금, 같은 contractId면 통과 (PASS)
     * 계약 없는 기간 수정·추가 기존 동일 동작 대표 2건 (PASS)
     * 없는 editVersion 지정 시 기존 PRICE_NOT_FOUND 발생 (PASS)
   - `src/services/sales/priceList.contractLock.test.ts`:
     * 계약 기간 삭제 시 contractId 미지정/불일치 시 409 CONTRACT_LOCKED 및 `tx.update`/`tx.set` 0회 호출 검증 (PASS)
     * 같은 contractId로 삭제 시 정상 삭제 1회 수행 (PASS)
     * 계약 없는 기간 삭제는 기존 동작대로 정상 삭제 (PASS)
5. **검증 및 하네스**:
   - `error-leak-guard`: PASS (94 <= 94)
   - `kst-guard`: PASS (A=86, B=2, C=1)
   - `tsc --noEmit -p .`: PASS
   - `eslint --max-warnings 0`: PASS
   - `vitest run src/lib/sales src/services/sales src/app/api/sales/price-list`: 39 passed (39), 231 passed (231)
   - `line-guard`: PASS (200줄 초과 파일 수 28 <= 28, 변경 및 신규 파일 모두 200줄 이하)

## 3. verify 실제 실행 결과 및 exit code
- Exit Code: 0
- verify 실행 출력 끝 10줄:
```
 Test Files  39 passed (39)
      Tests  231 passed (231)
   Start at  16:42:27
   Duration  3.57s (transform 4.63s, setup 0ms, import 18.50s, tests 714ms, environment 7ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 처리하지 못한 항목
- 없음 (모든 요구사항 완료)

## 5. 작업 중 발견했으나 고치지 않은 것
- 없음 (owns 범위 밖 수정 일절 없음)
