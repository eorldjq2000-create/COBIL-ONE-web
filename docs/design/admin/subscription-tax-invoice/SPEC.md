# F13 구독료 세금계산서 — SPEC
## 1. 재사용
고객앱 `src/lib/finance/taxInvoice/{provider,providerFactory.server,popbillProvider,providerInvoice,modification}.ts` 를 공통 위치(MERGE-ADMIN 후 공통 폴더)에서 import. **TI-3(고객앱 발행 흐름 연결) 완료가 선행**.
## 2. 데이터
`SubscriptionInvoices/{paymentId}`(결정적 id → 멱등): `{company_code, amount, supply, vat(공급가 = round(amount/1.1) 내림 규칙 — 고객앱 calculateLineAmount 와 같은 절사), status:'PENDING'|'ISSUED'|'FAILED'|'BLOCKED_NO_BIZINFO'|'PROVIDER_NOT_CONFIGURED', mgt_key, nts_status, history}`.
## 3. 동작
관리자 크론(10분) 또는 결제 확정 훅: PAID & buyer_type=사업자 → 발행 시도. 환불 확정 → `planModification` 으로 수정 발행. 실패는 재시도 3회 후 FAILED + F4 알림.
## 4. 화면
`/subscription-invoices`: 상태별 목록, 재시도, 사업자정보 없음 목록(고객사에 요청 메일 — 기존 메일 경로).
## 5. 시험
멱등(같은 결제 2회 → 1건), 공급가·세액 절사, 키 없음 경로, 환불 수정 발행, 개인 구매자 제외.
## open
코빌 공급자 사업자정보 저장 위치(`businessInfo.ts` 재사용 여부), 발행 시점(결제 즉시 vs 월말 합산) — 사장님·세무 결정.

## 공통
- 경로는 MERGE-ADMIN 이후 `apps/admin/src/...`. 인증 `verifyAdmin` + MFA 세션. 쓰기 API 는 zod·`AdminLogs` 감사(비밀 마지막 4자리)·레이트리밋·공통 오류 응답.
- 관리자 앱 i18n 없음. 고객앱에 화면이 생기면 `t()` + ko.json 만(D3). 파일 ≤199줄.
