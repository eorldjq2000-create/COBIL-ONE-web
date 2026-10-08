# REPORT_PR1: 구매요청·RFQ 순수 로직 구현 보고서

## 1. 작업 번호별 대비 표

| # | 계획 작업 항목 | 구현 내용 | 결과 |
|---|---|---|---|
| 1 | `purchaseRequest.schema.ts`<br>- 품목 1~50개 검증<br>- `item_id` trim 1~100, 중복 금지<br>- `quantity` 양의 정수<br>- `est_price` 선택 정수≥0<br>- `needed_by` strict 날짜/과거 차단 | `CreatePurchaseRequestInputSchema`<br>`UpdatePurchaseRequestInputSchema`<br>`SubmitPurchaseRequestInputSchema`<br>- Zod `.min(1).max(50)` 및 `superRefine` 중복 trim 검사<br>- `isValidStrictDateString`, `isFutureOrTodayKst` 구현 | 완료 |
| 2 | `requisitionStatus.ts`<br>- `effectiveStatus(stored, approvalDoc\|null)`<br>- `canOpenRfq(pr, approvalDoc)`(T13)<br>- `canTransition` 전이표 | `effectiveStatus`: PENDING_APPROVAL 시 Approvals 상태(PENDING/APPROVED/REJECTED/WITHDRAWN) 파생, 누락 시 APPROVAL_MISSING, 나머지 저장값 우선<br>`canOpenRfq`: 파생 APPROVED + doc_type 구매요청서 + requester_uid 일치 + idempotency_key(`pr-{prId}-{submitSeq}`) 검증<br>`canTransition`: DRAFT, PENDING_APPROVAL, APPROVED, RFQ_OPEN 등 허용 전이 판별 | 완료 |
| 3 | `rfq.schema.ts`<br>- RFQ 생성(거래처 2~10 중복 불가, `due_date`≥오늘 KST)<br>- 견적 입력(`lines` RFQ 품목 1:1, 없는/추가 품목 금지, `unit_price` 양의 safe integer)<br>- 낙찰 입력(`vendor_id`, `expected_date`, `reason?`) | `CreateRfqInputSchema`<br>`QuoteLineSchema`<br>`SubmitQuoteInputSchema`<br>`AwardRfqInputSchema`<br>`validateQuoteLines` (1:1 품목 검증, 모르는 품목 및 중복/단가/누락 차단) | 완료 |
| 4 | `rfqCompare.ts`<br>- `compareQuotes(rfqItems, quotes)`<br>- 벤더별 `total`·`complete`·품목별 최저가 표시<br>- `lowestVendorId`(complete 중 합계 최저, 동률 사전순)<br>- `requiresReason(awardVendorId, result)`(Q2) | `compareQuotes`: 품목별 최저가 및 최저가 벤더 매핑, 벤더별 lines/total/complete 판정, complete 벤더 중 최저가 선출, 동률 시 vendor_id 사전순 정렬<br>`requiresReason`: 최저가 벤더 미선택 시 사유 필수(true)<br>`validateAwardReason`: 사유 5자 이상 필수 검증 | 완료 |

## 2. 변형 입력 테스트 목록

### `requisitionStatus.test.ts`
1. `결재 상태 4종 × 저장 상태 5종 전수 검증 (20종)`
2. `결재 문서 null 시 저장 상태 5종 검증`
3. `모든 조건 충족 시 canOpenRfq true 반환`
4. `결재 문서 null 시 false 반환`
5. `다른 doc_type 일 때 false 반환`
6. `다른 requester_uid 일 때 false 반환`
7. `다른 idempotency_key 일 때 false 반환`
8. `결재 상태가 APPROVED가 아니면 false 반환`
9. `정상 전이 경로 허용`
10. `비정상 전이 경로 차단`

### `rfqCompare.test.ts`
1. `기본 비교표 계산 및 품목별 최저가/완료 여부 확인`
2. `동률 합계 시 vendor_id 사전순 선정`
3. `전 벤더 미완료 시 lowestVendorId는 null`
4. `최저가가 미완료 벤더인 경우 complete 벤더만 lowestVendorId로 선정`
5. `최저가 벤더 낙찰 시 사유 불필요`
6. `최저가가 아닌 벤더 낙찰 시 사유 필수`
7. `lowestVendorId가 null일 때 사유 필수`
8. `사유 5자 이상 필수 검증`

### `purchaseSchemas.test.ts`
1. `품목 0개 및 51개 거절`
2. `중복 item_id (공백 차이 포함 A 및 A) 거절`
3. `quantity 0, 1.5, 3(문자열), 음수 거절`
4. `est_price 음수, 소수 거절`
5. `needed_by 과거 날짜 및 2026-02-30 거절`
6. `거래처 1곳, 11곳, 중복 거래처 거절`
7. `견적 단가 0, 음수, 소수, 1e21 거절`
8. `견적 품목 일치 검증: 일부 누락, 모르는 품목 거절`

총 26개 테스트 전체 통과 (vitest 26/26 PASS).

## 3. verify 실행 결과 (끝 10줄)

```
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- Exit Code: 0
