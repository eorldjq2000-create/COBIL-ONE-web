# PR3 작업 보고서 — RFQ 생성·견적 입력·취소 API

## 1. 작업 번호별 대비 표

| 작업 번호 | 요구사항 | 구현 내용 및 상태 |
|---|---|---|
| 1. `POST /api/trade/rfqs` | `canManageWarehouse` 권한 확인, PR 읽기→결재 문서 읽기→`canOpenRfq`→벤더마다 `Clients/{id}` 실존·`is_deleted!==true`·`company_code` 일치 확인. 단일 tx에서 PR를 `RFQ_OPEN`+`rfq_id`로, RFQ 문서(품목 스냅샷, 벤더 서버 이름) 생성. 멱등키 필수(`RFQ_{key}`). 기생성 PR은 409. | `createRfq` 구현 완료. `canOpenRfq` 및 거래처 검증 완료 후 단일 트랜잭션 내 PR 상태 업데이트 및 RFQ 생성. 멱등키 충돌 방지 및 재호출 시 기존 문서 반환(200). 통과. |
| 2. `PUT /[id]/quotes` | 벤더 1곳분: OPEN 일 때만 허용, `vendor_id` ∈ RFQ.vendors, 품목 1:1 일치(strictOneToOne), `total_amount` 서버 계산, `revision+1`, `entered_by`. 덮어쓰기 허용. | `submitQuote` 구현 완료. `validateQuoteLines`로 1:1 일치 검증, 단가 안전 정수 검증, 서버 단가×수량 계산 `total_amount` 산출, revision 증가 반영. 통과. |
| 3. `GET /[id]` | RFQ+견적들+`compareQuotes` 결과 (서버 계산 `result`와 `comparison` 및 원본 둘 다 반환). | `getRfqById` 구현 완료. `branchScope` 격리 검사 후 RFQ, Quotes 및 `compareQuotes` 결과 일괄 반환. 통과. |
| 4. `DELETE /[id]` | 취소: OPEN 일 때만 `CANCELED`, PR를 APPROVED로 되돌리고 `rfq_id:null`(동일 tx). AWARDING/AWARDED는 409. | `cancelRfq` 구현 완료. 단일 tx에서 PR 원복(`APPROVED`, `rfq_id: null`) 및 RFQ 상태 `CANCELED` 처리. 낙찰 진행/완료 건 409 방어. 취소 후 재개방 가능. 통과. |
| 5. `GET /api/trade/rfqs` | 목록 조회: limit 100, 메모리 필터, scope 필터. | `listRfqs` 구현 완료. `readBranchSwitch` + `branchScope` 기반 `filterByScope` 및 status/pr_id 메모리 필터링. 복합 인덱스 0개 준수. 통과. |

## 2. 변형 입력 테스트 목록

- **`src/services/purchase/rfqService.test.ts`**:
  - `정상 RFQ 생성: PR -> RFQ_OPEN + rfq_id, RFQ 문서 생성 (writes=2)`
  - `동일 멱등키 재생성: 기존 문서 반환 및 writes=0`
  - `cancelRfq 및 취소 후 재생성 성공`
- **`src/services/purchase/rfqService.rejection.test.ts`**:
  - `존재하지 않는 PR 및 이미 RFQ 있는 PR 거절 (writes=0)`
  - `결재 미승인 또는 타 PR 결재문서 거절 (writes=0)`
  - `거래처 삭제, 타사 거래처, 빈 거래처 ID 거절 (writes=0)`
  - `cancelRfq: AWARDED 및 non-OPEN 취소 거절 (writes=0)`
- **`src/services/purchase/rfqQuotes.test.ts`**:
  - `정상 견적 입력: total_amount 서버 계산 및 revision 1, 마감 지난 OPEN 허용 (writes=1)`
  - `견적 덮어쓰기: revision 증가 (1 -> 2)`
  - `견적 거절 케이스: RFQ 밖 벤더, 품목 누락, CANCELED 상태 (writes=0)`
  - `getRfqById 및 listRfqs 조회`
- **`src/app/api/trade/rfqs/route.test.ts`**:
  - `권한 검증: 미인증 401, 권한 없음 403, master/admin 통과`
  - `멱등키 누락 400`
  - `벤더 유효성: 1곳, 11곳, 중복 400`
  - `정상 생성(201) 및 동일 멱등키 재생성(200)`
  - `GET 목록 조회 (200)`
- **`src/app/api/trade/rfqs/[id]/route.test.ts`**:
  - `GET /[id]: 정상 조회 (200) 및 comparison 반환`
  - `GET /[id]: 존재하지 않는 RFQ 404`
  - `DELETE /[id]: OPEN RFQ 취소 (200), PR 원복 및 rfq_id: null`
  - `DELETE /[id]: AWARDED RFQ 취소 시도 -> 409`
  - `권한 검증: 401, 403`
- **`src/app/api/trade/rfqs/[id]/quotes/route.test.ts`**:
  - `정상 견적 등록: 200, total_amount 서버 계산 (writes=1)`
  - `입력 검증: unit_price 0, 소수점, 문자열 -> 400`
  - `RFQ 밖 거래처 거절: 400`
  - `OPEN이 아닌 RFQ (CANCELED) 거절: 409`
  - `권한 검증: 401, 403`

## 3. 파일 목록 및 200줄 래칫 준수 여부

- `src/services/purchase/rfqService.ts`: 124 lines (owns)
- `src/services/purchase/rfqTypes.ts`: 53 lines (new parts)
- `src/services/purchase/rfqQuery.ts`: 78 lines (new parts)
- `src/services/purchase/rfqActions.ts`: 121 lines (new parts)
- `src/app/api/trade/rfqs/route.ts`: 121 lines (owns)
- `src/app/api/trade/rfqs/[id]/route.ts`: 96 lines (owns)
- `src/app/api/trade/rfqs/[id]/quotes/route.ts`: 59 lines (owns)
- `src/services/purchase/rfqService.test.ts`: 157 lines (new test)
- `src/services/purchase/rfqService.rejection.test.ts`: 176 lines (new test)
- `src/services/purchase/rfqQuotes.test.ts`: 168 lines (new test)
- `src/app/api/trade/rfqs/route.test.ts`: 164 lines (new test)
- `src/app/api/trade/rfqs/[id]/route.test.ts`: 128 lines (new test)
- `src/app/api/trade/rfqs/[id]/quotes/route.test.ts`: 152 lines (new test)
- `REPORT_PR3.md`: 본 보고서 (owns)

모든 신규 파일이 200줄 이하를 엄격히 준수하였습니다.

## 4. verify 실행 결과 (끝 10줄)

```
[i18n-checker] Currently registered translation keys count: 7114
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
