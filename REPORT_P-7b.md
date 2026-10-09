# REPORT: P-7b — 고객 조회 포털 조회 API ② (출하·거래명세서·청구서·원장)

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/app/api/portal/shipments/route.ts` (신규)
- `src/app/api/portal/shipments/[id]/delivery-note/route.ts` (신규)
- `src/app/api/portal/invoices/route.ts` (신규)
- `src/app/api/portal/ledger/route.ts` (신규)
- `src/lib/portal/trackingUrl.ts` (신규)
- `src/lib/portal/trackingUrl.test.ts` (신규)
- `src/lib/portal/portalDocViews.ts` (신규)
- `src/lib/portal/portalDocViews.test.ts` (신규)
- `src/lib/portal/portalAccessLog.ts` (신규)
- `src/app/api/portal/isolation.b.test.ts` (신규)
- `REPORT_P-7b.md` (신규)

## 2. 라우트별 구현 결과
1. **GET /api/portal/shipments**
   - 거래처별 출하 목록 20건 페이징 (`client_id == auth.user.client_id`, `created_at desc`).
   - 허용 뷰 매핑: `shipment_no`, `order_number?`, `created_at`(KST), `status`, `carrier_name`, `tracking_number`, `tracking_url?`, `delivered_at?`.
   - `receiver_name` 등 내부 정보 완전 제외, 외부 택배사 호출 없음.
   - 커서 검증: 거래처 불일치·형식 오류 시 400 `INVALID_CURSOR`.

2. **GET /api/portal/shipments/[id]/delivery-note**
   - 거래명세서 인쇄용 데이터 응답 (`validatePortalPathId`, 본인 거래처 검증).
   - 없는 ID, 다른 거래처 문서, 다른 회사 문서 조회 시 동일한 403 `PORTAL_FORBIDDEN` (정보 노출 차단).
   - 인쇄 데이터 구성: 판매 회사 문서 정보(`document_profile` — 직인 `seal_data_url` 제외), 거래처, 품목·규격·수량·단가·금액, 출하일.
   - 정상 조회 시 `DOWNLOAD_DELIVERY_NOTE` 접근 로그 기록, 기록 실패 시 500 에러 처리.

3. **GET /api/portal/invoices**
   - 매출 세금계산서 목록 20건 페이징 (`client_id == auth.user.client_id`, `type == '매출'`, `created_at desc`).
   - 허용 뷰 매핑: `date`, `supply_amount`, `tax_amount`, `total`, `status`, `app_no`.
   - 커서 검증: 거래처 불일치·형식 오류 시 400 `INVALID_CURSOR`.

4. **GET /api/portal/ledger**
   - 거래처 미수금 잔액 및 원장 내역 조회 (`clientReceivables` 3종 `SALE`, `COLLECTION`, `RETURN`).
   - 날짜 범위 검증: `validatePortalDateRange` (기본 최근 3개월, 최대 366일, 초과 시 400 `INVALID_DATE_RANGE`).
   - 잔액 계산: 공용 순수 함수 `ledgerBalance(validDocs, 'id:' + client_id)` 사용으로 내부 미수금 API와 100% 정합성 보장.
   - 원장 스위치 통제: `show_ledger === false`인 경우 `{ balance, as_of }`만 반환하며 접근 로그를 남기지 않음 (기록 0).
   - 원장 열람 허용 시: 이월 잔액(`opening_balance`), 기간 내 원장 항목 최대 500건 반환 및 `VIEW_LEDGER` 접근 로그 기록 (실패 시 500).

5. **격리 및 정합성 테스트 (src/app/api/portal/isolation.b.test.ts)**
   - 외부 ID 행렬 403 / 커서 400 검증 통과.
   - 내부 미수금 API(`src/app/api/sales/receivables/route.ts`)와의 잔액 정합성 100% 일치 검증 통과.
   - `PENDING_EMAIL` 계정 시 4개 라우트 모두 403 `EMAIL_UNVERIFIED` 차단 및 대상 컬렉션 읽기 0 검증 통과.

## 3. Verify 실행 결과 (종료 10줄)
```
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-p-7b

 Test Files  30 passed (30)
      Tests  187 passed (187)
   Start at  00:51:25
   Duration  2.31s (transform 3.02s, setup 0ms, import 9.45s, tests 1.43s, environment 6ms)

[Portal Auth Points Gate] PASS (모든 검사 통과)
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- Verify 종료 코드: exit 0 (전체 통과)
