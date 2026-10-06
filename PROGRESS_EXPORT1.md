# PROGRESS_EXPORT1 — 서버 내보내기(읽기 전용) 구현 진행 보고

## 1. 개요
- 연동 토론 합의 4번(2026-10-06)에 따른 서버 읽기 전용 내보내기(CSV·XLSX) 5종 구현 완료
- 품목, 거래처, 수주, 발주, 일반전표 데이터 대상
- 권한별 403 차단(Firestore 읽기 0회), 민감 필드(주민·계좌·카드·비밀값·내부 플래그) 제외, CSV 수식 주입 방지, KST 날짜, 최대 10,000건 제한 및 초과 시 `X-Export-Truncated: 1` 헤더, 워크스페이스 설정 카드 UI 및 4개 로케일 번역 완료

## 2. 컬렉션별 실제 필드·근거 파일:줄 및 권한 키
1. **Items (품목)**
   - 컬렉션: `Companies/{cc}/Items`
   - 권한 키: `canViewWarehouse`
   - 근거 파일: `src/services/inventory/itemUpdate.ts:9-13`, `src/hooks/item/types.ts:1-18`
   - 업무 필드: `sku_code`(품목코드), `item_name`(품목명), `spec`(규격), `unit`(단위), `quantity`(재고수량), `safety_stock`(안전재고), `price`(단가), `status`(상태), `location`(보관위치), `item_type`(품목구분), `expiration_date`(유효기간), `created_at`(등록일시)

2. **Clients (거래처)**
   - 컬렉션: `Companies/{cc}/Clients`
   - 권한 키: `canViewSales`
   - 근거 파일: `src/services/finance/counterparties.ts:3-17,60-71`
   - 업무 필드: `client_name`(거래처명), `business_number`(사업자등록번호, fallback: `biz_no`), `contact`(담당자연락처), `email`(이메일), `credit_limit`(신용여신한도), `created_at`(등록일시)

3. **SalesOrders (수주)**
   - 컬렉션: `Companies/{cc}/SalesOrders`
   - 권한 키: `canViewSales`
   - 근거 파일: `src/services/sales.service.ts:145-156`
   - 업무 필드: `order_number`(수주번호), `client_name`(거래처명), `status`(상태), `delivery_date`(납기일자), `supply_amount`(공급가액), `vat`(부가세액), `total_amount`(합계금액), `memo`(메모), `created_at`(등록일시)

4. **PurchaseOrders (발주)**
   - 컬렉션: `Companies/{cc}/PurchaseOrders`
   - 권한 키: `canViewWarehouse`
   - 근거 파일: `src/services/purchase.service.ts:96-111`
   - 업무 필드: `po_number`(발주번호), `supplier_name`(공급사명, fallback: `vendor_name`), `expected_date`(납기요청일, fallback: `request_date`), `total_amount`(발주총액), `status`(상태), `created_at`(등록일시)

5. **JournalEntries (일반전표)**
   - 컬렉션: `Companies/{cc}/JournalEntries`
   - 권한 키: `canViewFinance`
   - 근거 파일: `src/validators/journalEntry.schema.ts:17-55`, `src/app/api/finance/journal-entries/route.ts:50-57`
   - 업무 필드: `date`(전표일자), `type`(구분), `description`(적요), `total_amount`(총금액), `supply_amount`(공급가액), `tax_amount`(세액), `status`(상태), `client_name`(거래처명), `project_name`(프로젝트명), `category`(카테고리), `created_at`(등록일시)

## 3. 접속기록(ALOG) 후속 과제
- ALOG 합류 후 `GET /api/export/clients` 를 DOWNLOAD_ROUTES 에 추가 필요

## 4. Verify 결과 (exit code: 0)
```
PASS view-inline guard: 0 violations found
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-export1

 Test Files  2 passed (2)
      Tests  13 passed (13)
   Start at  20:01:18
   Duration  1.33s (transform 99ms, setup 0ms, import 924ms, tests 34ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 6606
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (7) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (96) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (668) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
```
