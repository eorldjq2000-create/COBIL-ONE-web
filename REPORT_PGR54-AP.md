# REPORT: PGR54-AP 자동결제(빌링키·갱신 cron) + RFD 경미 3건

## 1. 개요
- **배치 ID**: PGR54-AP
- **목적**: B-S2 AP 빌링키 등록·해지와 구독 자동 갱신 cron을 v2 PG에 구축하고, PGR53-RFD 검수 경미 3건(포트원 설정 확인 순서, DB 시계 기반 24시간 판정, 멈춘 환불 굶김 방지 정렬/체크마크)을 외과적으로 해결.

## 2. 변경 파일 및 줄 수 검증 (Line Guard: 전 파일 199줄 이하 준수)

| 파일 경로 | 작업 구분 | 줄 수 | 설명 |
|---|---|---|---|
| `db/migrations/0053_refund_stuck_fix.sql` | 신규 | 42 | `last_checked_at` 열 추가, `operator_refund_stuck` DB 시계/정렬, `operator_refund_mark_checked` 함수 |
| `db/migrations/0054_autopay.sql` | 신규 | 82 | `billing_key`, `subscription_renewal_route`, `subscription` 확장(auto_renew/attempts/next_attempt_at), `payment` renewal_key |
| `src/server/billing/portone/client.ts` | 수정 (추가만) | 198 | 기존 함수 보존, `assertPortOneConfigured`, `getPortOneBillingKey`, `payWithPortOneBillingKey`, `deletePortOneBillingKey` 추가 |
| `src/server/billing/autopay/billingKeyCrypto.ts` | 신규 | 38 | AES-256-GCM 빌링키 암/복호화 (AAD: `billing-key:v1:${companyId}`, v1 바이트) |
| `src/server/billing/autopay/billingKeys.ts` | 신규 | 147 | 빌링키 등록/해지 서비스 (`registerBillingKey`, `revokeBillingKey`, outbox) |
| `src/server/billing/autopay/renewal.ts` | 신규 | 144 | 구독 자동갱신 엔진 (`renewDueSubscriptions`, tx A, 포트원 결제, tx B 및 백오프 재시도) |
| `src/app/api/v2/billing/billing-keys/route.ts` | 신규 | 19 | 빌링키 등록 POST 엔드포인트 (`defineRoute`, action 'create', resourceType 'payment') |
| `src/app/api/v2/billing/billing-keys/revoke/route.ts` | 신규 | 15 | 빌링키 해지 POST 엔드포인트 (`defineRoute`, action 'update', resourceType 'payment') |
| `src/app/api/v2/cron/subscription-renewal/route.ts` | 신규 | 24 | 구독 갱신 cron POST 엔드포인트 (`requireCronSecret`, `x-cron-secret` 검증) |
| `apps/admin/src/server/refunds.ts` | 수정 | 109 | `operator_refund_begin` 실행 전 `assertPortOneConfigured()` 선행 검사 |
| `apps/admin/src/server/refundReconcile.ts` | 수정 | 111 | DB 시계 `older_than_24h` 반영 및 포트원 조회 직후 `operator_refund_mark_checked` 기록 |
| `tests/pg/w4_bs2_refund_fix.test.ts` | 신규 | 150 | RFD 경미 3건 검증 시험 (F1~F3) |
| `tests/pg/w4_bs2_autopay_key.test.ts` | 신규 | 180 | 빌링키 등록/해지 검증 시험 (K1~K13) |
| `tests/pg/w4_bs2_autopay_renewal.test.ts` | 신규 | 199 | 자동갱신 cron 엔진 검증 시험 (N1~N13) |

## 3. 기계적 검증 단계별 결과 (Verify Results)

1. **타입 검사 (루트 프로젝트)**
   - 명령: `npx tsc --noEmit -p .`
   - 결과: **PASS (exit code 0, 에러 0건)**
2. **타입 검사 (관리자 앱)**
   - 명령: `npx tsc --noEmit -p apps/admin`
   - 결과: **PASS (exit code 0, 에러 0건)**
3. **코드 스타일 & 린트 검사**
   - 명령: `npm run lint`
   - 결과: **PASS (exit code 0, errors=0)**
4. **파일 길이 가드 (Line Guard 200줄 래칫)**
   - 명령: `node scripts/harness/line-guard.mjs`
   - 결과: **PASS (200줄 초과 파일 개수: 0 / 기준선: 0)**
5. **단위 및 통합 테스트 실행**
   - 명령: `npx vitest run -c vitest.pg.config.mts tests/pg/w4_bs2_refund_fix.test.ts tests/pg/w4_bs2_autopay_key.test.ts tests/pg/w4_bs2_autopay_renewal.test.ts tests/pg/w4_bs2_refund.test.ts tests/pg/w4_bs2_refund_reconcile.test.ts tests/pg/w4_bs2_reconcile.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/w4_ad_operator.test.ts tests/pg/fk_index.test.ts tests/pg/sec_hardening.test.ts tests/pg/sensitive_columns_registry.test.ts tests/pg/pgr4_i_db.test.ts`
   - 결과: **전체 13개 테스트 파일 107개 테스트 전체 통과 (exit code 0)**

## 4. 시험 이름별 PASS 목록

### RFD 경미 3건 (`tests/pg/w4_bs2_refund_fix.test.ts`)
- [x] **F1 키 없음**: `PORTONE_API_SECRET` 없으면 tx1 전 503 `PORTONE_NOT_CONFIGURED` 반환, refund 0행, 취소 0회.
- [x] **F2 DB 시계**: `created_at` 25시간 전, now 인자 조작과 무관하게 DB 시계 기준으로 older_than_24h 판정 → FAILED & `NOT_CANCELLED_24H`.
- [x] **F3 굶김 방지**: `PG_REQUESTED` 환불 51건 생성 후 1차 50건 조회 및 `last_checked_at` 갱신, 2차 조회 시 1차에서 누락된 1건 최우선 선택 확인 및 51건 전체 체크 기록.

### 빌링키 등록/해지 (`tests/pg/w4_bs2_autopay_key.test.ts`)
- [x] **K1 정상 등록**: 포트원 ISSUED 확인, 201 응답, 평문 미노출, 암호화 바이트 검증, 구독 auto_renew=true, subscription_renewal_route 1행 등록.
- [x] **K2 남의 고객**: customer.id 불일치 시 400 `BILLING_KEY_INVALID`, DB 0행.
- [x] **K3 다른 상점**: storeId 불일치 시 400 `BILLING_KEY_INVALID`, DB 0행.
- [x] **K4 삭제된 키**: status 'DELETED' 키 400 `BILLING_KEY_INVALID`, DB 0행.
- [x] **K5 GET 실패**: 포트원 조회 에러(throw, 404, 500) 시 502 `PORTONE_LOOKUP_FAILED`.
- [x] **K6 중복 등록**: 이미 ACTIVE 빌링키 존재 시 409 `BILLING_KEY_EXISTS`.
- [x] **K7 권한 없음**: `payment` create 권한 없는 회원 403 차단, 포트원 호출 0회.
- [x] **K8 잘못된 body**: 빈 문자열, 201자 초과, strict 스키마 위반 시 400 차단.
- [x] **K9 암호화 키 없음**: `BILLING_KEY_ENCRYPTION_KEY` 미설정 시 503 `BILLING_KEY_ENCRYPTION_NOT_CONFIGURED`.
- [x] **K10 해지 성공**: 200 반환, 키 상태 REVOKED, revoked_at 기록, 구독 auto_renew=false, 포트원 DELETE 1회 호출.
- [x] **K11 해지 시 DELETE 실패**: 포트원 DELETE 실패해도 200 반환 및 outbox `billing_key_delete_failed` 발행.
- [x] **K12 해지 대상 없음**: ACTIVE 키 미존재 시 404 `BILLING_KEY_NOT_FOUND`.
- [x] **K13 테넌트 격리**: 회사 B 세션에서 회사 A의 빌링키 조회 불가(0행) 및 route 테이블에 비밀키 열 없음 확인.

### 자동 갱신 cron (`tests/pg/w4_bs2_autopay_renewal.test.ts`)
- [x] **N1 성공**: POST 200, GET PAID 확인, renewed=1, 새 payment/invoice PAID, starts_on/ends_on 자동 연장, 견적 금액 대조.
- [x] **N2 재실행 방지**: N1 직후 재실행 시 추가 결제/호출 0회.
- [x] **N3 실패 1회**: GET FAILED 시 payment FAILED, 구독 PAST_DUE, renewal_attempts=1, next_attempt_at +1일 지수 백오프.
- [x] **N4 재시도 일정**: attempts 2회(+3일), 3회(+7일), 4회 이상 시 status 'SUSPENDED' 및 next_attempt_at NULL.
- [x] **N5 미래 일정**: next_attempt_at이 미래인 경우 갱신 스킵(POST 0회).
- [x] **N6 UNKNOWN 뒤 재호출**: 1차 타임아웃/404로 PENDING 유지, 2차 실행 시 동일 provider_payment_id로 409 ALREADY_PAID 수신 후 GET PAID 최종 확정.
- [x] **N7 가격 인상**: 플랜 가격 인상 시 결제 청구 스킵 및 outbox `renewal_price_increase` 발행 (중복 방지 dedupe).
- [x] **N8 빌링키 없음**: 빌링키 REVOKED 시 결제 스킵.
- [x] **N9 auto_renew false**: auto_renew 꺼진 경우 스킵.
- [x] **N10 기간 선점**: 동일 renewal_key의 PENDING 결제 사전 선점 시 신규 생성 없이 해당 결제로 결제 수행.
- [x] **N11 금액 불일치**: 포트원 PAID 금액 불일치 시 취소 1회 호출 및 payment FAILED(`AMOUNT_MISMATCH`).
- [x] **N12 cron 라우트 인증**: cron secret 없거나 틀리면 401 차단, 올바르면 200 JSON 요약 반환.
- [x] **N13 타 테넌트 격리**: 빌링키 없는 회사 B는 만료일 도래해도 상태 불변 및 결제 0회.

### 기존 및 보안/인덱스 회귀 테스트
- [x] `tests/pg/w4_bs2_refund.test.ts`: 운영자 환불 서버 테스트 (9 passed)
- [x] `tests/pg/w4_bs2_refund_reconcile.test.ts`: 환불 대사 cron 테스트 (8 passed)
- [x] `tests/pg/w4_bs2_reconcile.test.ts`: 결제 대사 cron 테스트 (9 passed)
- [x] `tests/pg/w4_bs1_payment.test.ts`: 결제 생성 및 검증 테스트 (12 passed)
- [x] `tests/pg/w4_bs1_webhook.test.ts`: 결제 웹훅 처리 테스트 (8 passed)
- [x] `tests/pg/w4_ad_operator.test.ts`: 운영자 관리/인증 테스트 (11 passed)
- [x] `tests/pg/fk_index.test.ts`: 전사 외래키 선두 인덱스 누락 0건 검증 (1 passed)
- [x] `tests/pg/sec_hardening.test.ts`: SECURITY DEFINER 함수 PUBLIC 차단 및 search_path 검증 (4 passed)
- [x] `tests/pg/sensitive_columns_registry.test.ts`: 민감 열 감사 가림 등록부 검증 (7 passed)
- [x] `tests/pg/pgr4_i_db.test.ts`: 초대 DB RLS 및 경계 검증 (12 passed)

## 5. 남은 막음 표 (Remaining Blockers Table)

| 파일:줄 / 영역 | 기다리는 기능 / 사유 |
|---|---|
| `apps/admin/src/server/refundReconcile.ts` | PAID 24h→FAILED 처리 시 포트원 cancellations 목록을 직접 조회하지 않음 (이번 범위 밖) |
| 인프라 / cron 트리거 | cron 3종(`payment-reconcile`, `refund-reconcile`, `subscription-renewal`) Vercel/외부 크론 스케줄러 미등록 |
| 비즈니스 이벤트 컨슈머 | outbox 토픽 `refund_stuck`, `payment_failed`, `renewal_price_increase`, `billing_key_delete_failed`의 외부 알림/처리 소비자 미구현 (0건) |
| 마이그레이션 전략 | 레거시 Firestore 빌링키(`customerId=uid`)의 v2 Postgres(`customerId=cmp_{companyId}`) 이관 규칙 및 배치 부재 |
| 프론트엔드 결제 화면 | 결제 화면 SDK 연동 시 `customerId`를 `cmp_${companyId}` 형식으로 전달하는 프론트엔드 변경 계약은 B-U 작업 범위 |
