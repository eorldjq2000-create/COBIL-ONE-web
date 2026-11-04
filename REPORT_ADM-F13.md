# REPORT: ADM-F13 구독료 세금계산서 발행

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `apps/admin/src/lib/subscriptionInvoice/types.ts` (68줄, owns 일치)
- `apps/admin/src/lib/subscriptionInvoice/supplierInfo.ts` (20줄, owns 일치)
- `apps/admin/src/lib/subscriptionInvoice/calculation.ts` (80줄, owns 일치)
- `apps/admin/src/lib/subscriptionInvoice/calculation.test.ts` (85줄, owns 일치)
- `apps/admin/src/lib/subscriptionInvoice/popbillClient.ts` (172줄, owns 일치)
- `apps/admin/src/lib/subscriptionInvoice/service.ts` (179줄, owns 일치)
- `apps/admin/src/lib/subscriptionInvoice/service.test.ts` (159줄, owns 일치)
- `apps/admin/src/lib/subscriptionInvoice/query.ts` (63줄, owns 일치)
- `apps/admin/src/app/api/cron/subscription-invoices/route.ts` (90줄, owns 일치)
- `apps/admin/src/app/api/cron/subscription-invoices/route.test.ts` (39줄, owns 일치)
- `apps/admin/src/app/api/admin/subscription-invoices/route.ts` (96줄, owns 일치)
- `apps/admin/src/app/api/admin/subscription-invoices/route.test.ts` (98줄, owns 일치)
- `apps/admin/src/app/api/admin/subscription-invoices/[id]/retry/route.ts` (51줄, owns 일치)
- `apps/admin/src/app/api/admin/subscription-invoices/[id]/retry/route.test.ts` (59줄, owns 일치)
- `apps/admin/src/app/api/admin/subscription-invoices/[id]/refund/route.ts` (75줄, owns 일치)
- `apps/admin/src/app/api/admin/subscription-invoices/[id]/refund/route.test.ts` (60줄, owns 일치)
- `apps/admin/src/app/api/admin/subscription-invoices/[id]/request-bizinfo/route.ts` (51줄, owns 일치)
- `apps/admin/src/app/subscription-invoices/page.tsx` (141줄, owns 일치)
- `apps/admin/src/app/subscription-invoices/InvoiceTable.tsx` (169줄, owns 일치)
- `apps/admin/src/app/subscription-invoices/InvoiceStatusBadge.tsx` (50줄, owns 일치)
- `REPORT_ADM-F13.md` (owns 일치)
※ 모든 신규/수정 파일은 195줄 이하(`wc -l <= 195`)를 100% 준수함.

## 2. 검증 (verify) 실제 출력과 Exit Code
- 단위 테스트 실행: `npx vitest run src/lib/subscriptionInvoice src/app/api/cron/subscription-invoices src/app/api/admin/subscription-invoices`
```
 RUN  v4.1.10 C:/tmp/mydb-cloud/apps/admin

 ✓ src/lib/subscriptionInvoice/calculation.test.ts (11 tests) 6ms
 ✓ src/app/api/admin/subscription-invoices/[id]/retry/route.test.ts (2 tests) 10ms
 ✓ src/app/api/admin/subscription-invoices/route.test.ts (4 tests) 14ms
 ✓ src/app/api/admin/subscription-invoices/[id]/refund/route.test.ts (2 tests) 12ms
 ✓ src/lib/subscriptionInvoice/service.test.ts (7 tests) 5ms
 ✓ src/app/api/cron/subscription-invoices/route.test.ts (3 tests) 8ms

 Test Files  6 passed (6)
      Tests  29 passed (29)
   Start at  20:21:35
   Duration  991ms (tests 55ms)
Exit code: 0
```
- 린트 가드 검증: `npm run lint` (`node scripts/harness/lint-guard.mjs`)
```
[Lint Guard] ESLint 규칙 위반 발견 건수: 134 (허용 기준선: 138)
[Lint Guard] PASS: 기준선을 134로 낮출 수 있습니다. (현재: 134 / 기존: 138)
Exit code: 0
```

## 3. SPEC Open 항목 결정 명시
1. **공급자 정보 위치**:
   - `src/lib/legal/businessInfo.ts`의 `BUSINESS_INFO`를 기준으로 공급자 상수를 구성(`apps/admin/src/lib/subscriptionInvoice/supplierInfo.ts`).
   - 사업자번호: `1432902140`, 상호: `코빌(COBIL)`, 대표자: `정지우`, 사업장주소: `부산광역시 사상구 백양대로 880, 113동 501호(모라동, 우신아파트)`.
2. **발행 시점**:
   - 결제 즉시(immediate) 및 10분 주기 크론 배치 병행. 결제 건당 Firestore `SubscriptionInvoices/{payment_id}` 결정적 문서 ID로 100% 멱등 발행.
3. **가짜 발행 금지 (Fail-Closed & Waiting List)**:
   - 팝빌 연동 키(`popbill_id`, `popbill_auth_key_enc`) 미설정 시 절대 가짜 성공(MOCK) 처리하지 않고 `PROVIDER_NOT_CONFIGURED` 상태로 등록하여 관리자 대기 목록으로 관리.

## 4. 못 한 항목
- 없음 (계약된 모든 핵심 기능 및 UI 완료).
- 상위 오케스트레이터의 공유 파일 와이어링(`apps/admin/vercel.json`, `Sidebar.tsx`) 대기.

## 5. 범위 밖이라 안 고친 발견 사항 및 규칙 변경 목록
- `Sidebar.tsx` 및 `vercel.json`은 공유 파일 보호 규칙에 따라 수정하지 않음 (오케스트레이터가 메뉴 및 크론 주기 등록 예정).
- `firestore.rules` 변경 제안:
  - `SubscriptionInvoices/{paymentId}` 컬렉션은 관리자 백오피스 및 크론(서버 전용)이 관리하므로, 고객앱 클라이언트의 직접 읽기/쓰기를 차단(`match /SubscriptionInvoices/{invoiceId} { allow read, write: if false; }`)하는 규칙 추가 권장.
