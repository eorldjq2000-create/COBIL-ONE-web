# REPORT SP1: 단가 계약 화면 + 서버 정정

## 1. 계획(1~8) 대비 구현 표

| 번호 | 요구사항 | 구현 내용 | 결과 |
|---|---|---|---|
| 1 | POST 권한 검증 | role 'master'/'admin' 또는 `checkWritePermission(uid, cc, 'canManageWarehouse', adminDb)` 검사, 미보유 시 403 에러(`단가 계약 등록 권한이 없습니다. (권한: canManageWarehouse)`) 및 쓰기 0회 차단 | PASS |
| 2 | POST 입력 검증 | item_id/vendor_id 비어있지 않은 문자열, contract_unit_price 0 초과 유한수, moq 양의 정수(생략 시 1), lead_time_days 0~365 정수(생략 시 3), valid_from/valid_to YYYY-MM-DD 및 valid_to >= valid_from, currency 허용 목록('KRW'\|'USD'\|'JPY'\|'CNY'\|'EUR') 검증, 위반 시 400 | PASS |
| 3 | 거래처 실존 검사 | `Companies/{cc}/Clients/{vendor_id}` 조회, 미존재 또는 `is_deleted` 시 400('거래처를 찾을 수 없습니다.'). `vendor_name`은 거래처 문서의 `name ?? client_name`, `item_name` 미입력 시 `item_id` 대체, `valid_from` 생략 시 `toKstDateString()`, `valid_to` 생략 시 `null`(무기한) | PASS |
| 4 | GET 개선 | `.limit(200)` 추가, `quantity` 파라미터가 양의 정수가 아닐 경우 400 반환 | PASS |
| 5 | 기존 route.test.ts | 정상 POST 테스트 픽스처에 role: 'admin' 및 Clients 문서 조회 mock 추가, GET mock 체인 limit 추가, 기존 expect 문 보존 | PASS |
| 6 | priceContract.logic.ts | 순수 함수 `validateContractForm(form, todayKst)`(2번 검증 규칙 일치 오류 코드 반환) 및 `contractStatus(c, todayKst)`('ACTIVE'\|'EXPIRED'\|'SCHEDULED'\|'INACTIVE') 구현 | PASS |
| 7 | PriceContractsPanel.tsx | 최저가 추천 공급사 카드, 계약 목록 표(상태 배지 리터럴 switch t()), 단가 계약 등록 모달(`<ModalPortal>`, useClientsData 거래처 선택 드롭다운, validateContractForm 검증 후 POST, 토스트 안내, 파일 길이 183줄 <= 200줄) | PASS |
| 8 | PurchaseOrdersContent.tsx | 세 번째 탭 "단가 계약" 추가, 탭 전환 연결, 파일 길이 185줄 <= 200줄 유지 | PASS |

---

## 2. 기존 테스트 픽스처 변경 줄

`src/app/api/scm/price-master/route.test.ts`:
- **69행**: `userData: { company_code: 'COMP-1', role: 'admin' }` (정상 POST 테스트에 admin role 주입)
- **73~86행**: `adminDb.collection` mock에 `Clients` 서브컬렉션 분기 추가 (`exists: true, data: () => ({ name: '공급사', client_name: '공급사' })`) 및 `PriceContracts` doc/set mock 분기 처리
- **116~126행**: GET 테스트 mock 체인에 `route.ts`의 `.limit(200)` 요구사항 대응 `limit` 목 함수 추가
- **기존 expect 줄**: 단 1줄도 수정 또는 삭제하지 않고 100% 원형 유지

---

## 3. 테스트 이름 및 통과 내역

### (1) `src/app/api/scm/price-master/route.test.ts` (4 passed)
- `POST: OTP 등록 사용자 + claim 없음 → 401 MFA_REQUIRED 및 쓰기 0회`
- `POST: OTP 등록 사용자 + claim 일치 → 200 및 계약 저장`
- `GET: OTP 미등록 사용자 → 200 정상 조회`
- `POST: 구독 미보유(checkCompanyModules=false) → 403 MODULE_NOT_SUBSCRIBED 및 쓰기 0회`

### (2) `src/app/api/scm/price-master/route.sp1.test.ts` (9 passed)
- `1. 권한 없음: staff + checkWritePermission false → 403 및 set 0회`
- `2. 거래처 없음: Clients 문서 없음 → 400 및 set 0회`
- `3. is_deleted 거래처 → 400`
- `4. 단가 검증: 0, -1, "abc" → 400`
- `5. moq 1.5 → 400`
- `6. valid_to < valid_from → 400`
- `7. 통화 "XYZ" → 400`
- `8. 정상: vendor_name=거래처 문서 이름(요청값 무시), valid_to null, item_name 없으면 item_id`
- `9. GET: quantity 0 → 400`

### (3) `src/app/[lang]/orders/purchase-orders/components/priceContract.logic.test.ts` (13 passed)
- `정상 입력 시 오류 목록 빈 배열 반환`
- `생략 가능한 필드(moq, lead_time, dates) 생략 시 정상 통과`
- `item_id 빈 문자열 또는 공백 검출`
- `vendor_id 빈 문자열 검출`
- `단가 0, 음수, NaN, 비숫자 문자열 검출`
- `moq 0, 음수, 소수(1.5) 검출`
- `리드타임 음수, 365 초과, 소수 검출`
- `날짜 형식(YYYY-MM-DD) 및 기간 역전(valid_to < valid_from) 검출`
- `지원하지 않는 통화 검출`
- `1. INACTIVE: is_active가 false인 경우 항상 비활성`
- `2. EXPIRED: 종료일이 오늘 이전인 경우 만료`
- `3. SCHEDULED: 시작일이 오늘 이후인 경우 시작 예정`
- `4. ACTIVE: 오늘이 유효기간 내에 있거나 무기한(valid_to null)인 경우 활성`

---

## 4. verify 끝 10줄

```
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 6903
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 27 (기준선: 28)
[Line Guard] PASS: 기준선을 27로 낮출 수 있습니다. (현재: 27 / 기존 기준선: 28)
```
