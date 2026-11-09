# REPORT_W4_B-U: W4 확장 흐름 B-U — 구독·결제 화면 Postgres v2 연동 보고서

## 1. 개요 및 계약 이행 요약
- **목적**: 요금 선택부터 결제 결과·좌석 권리·토큰 잔액까지 서버 견적과 작업 키(Idempotency-Key)를 유지하여 중복 결제와 미확정 권리 개통을 방지하고 표준 Postgres v2 원장 기반으로 구독·결제 화면 UI를 재구성함.
- **소유 파일(`owns`) 준수**: 계약에 지정된 owns 범위 내 파일만 수정 및 생성함.
- **원칙 준수**: UTF-8 BOM 없음, 하위 에이전트 미사용, git commit/push 금지, 파일당 200줄 이하 원칙 준수, 포그라운드 실행.

---

## 2. 작업 파일 목록 (Owns 준수 대조)

### 수정된 기존 파일 (6개)
1. `src/app/[lang]/billing/components/useAiTokenPackages.ts`: Firebase Firestore(`SystemConfig/Pricing`) 구독 제거, 기본 정적 패키지 정의 제공 (9줄).
2. `src/app/[lang]/billing/fail/components/BillingFailView.tsx`: 결제 실패 시 보류 작업 키(`paymentSession`) 초기화 및 안전한 에러 코드/메시지 렌더링 (39줄).
3. `src/app/[lang]/billing/success/components/BillingSuccessView.tsx`: 쿼리 파라미터 조작에 의한 허위 성공 방지, `/api/v2/billing/rights` 및 `/api/v2/r/payments` 실서버 원장 대조 후 검증된 상태만 성공 표시 (98줄).
4. `src/app/[lang]/settings/billing/components/useBillingPricing.ts`: Firebase Firestore 제거, v2 `/api/v2/billing/rights` 연동을 통한 구독 상태 및 활성 모듈 동기화 (97줄).
5. `src/app/[lang]/settings/billing/history/components/BillingHistoryContent.tsx`: 옛 `/api/billing/payments` 직호출 제거 → `useV2List('payments')` 기반 연동 및 `listColumns` 허용 열(`amount_krw`, `paid_at`, `status`, `provider`, `provider_payment_id`)만 화면 렌더링 (176줄).
6. `src/components/billing/RefundRequestButton.tsx`: 옛 `/api/billing/refund-requests` 직호출 및 임의 환불 신청 차단 → 서버 `readOnly: true` 규격 및 후속 B-S 환불 액션 인계 전까지 "환불 요청 (준비 중)" 안전 안내 (70줄).

### 새로 생성된 파일 (6개)
1. `src/app/[lang]/billing/components/paymentSession.ts`: 클라이언트 결제 시도 세션(`idempotencyKey`, `paymentId`, `quoteTotal`) 및 서버 원장 재조회 검증 유틸 (93줄).
2. `src/app/[lang]/billing/__tests__/w4_result.ui.test.tsx`: 결제 결과 위조 차단 RED→GREEN 실제 행동 단언 UI 테스트 (113줄).
3. `src/app/[lang]/billing/__tests__/w4_checkout.ui.test.tsx`: 체크아웃 동의 및 멱등 작업 키 보존, 중복 클릭 차단 UI 테스트 (119줄).
4. `src/app/[lang]/settings/billing/__tests__/w4_subscription.ui.test.tsx`: 서버 확정 전 권리/토큰 0 및 무제한 폴백 차단 UI 테스트 (71줄).
5. `src/app/[lang]/settings/billing/__tests__/w4_refund.ui.test.tsx`: 거짓 성공 토스트 차단 및 listColumns 외 비밀 토큰 유출 방지 UI 테스트 (119줄).
6. `tests/e2e/w4/b.spec.ts`: 결제 미확정 차단, 결제 실패, 이력 테이블 Playwright E2E 테스트 (61줄).
7. `REPORT_W4_B-U.md`: 본 보고서.

---

## 3. 화면별 상태 및 자원 매핑 표

| 화면 경로 | 상태 | 참조 v2 자원 및 정의 위치 | 허용 필드(listColumns) | 비고 |
| :--- | :--- | :--- | :--- | :--- |
| `billing` | 옮김/부분 | `plan-versions` (`subscription_ai_portal_billing.ts:35`) | `plan_code`, `version_no`, `price_krw`, `valid_from` | 서버 권리 및 견적 기반 표시 |
| `billing/success` | 옮김 | `payments` (`subscription_ai_portal_pay.ts:21`), `billing/rights` | `provider_payment_id`, `status`, `paid_at`, `amount_krw` | 서버 원장 2단계 검증 완료 시만 성공 |
| `billing/fail` | 옮김 | `paymentSession` | - | 결제 취소/실패 시 세션 정리 및 에러 표시 |
| `settings/billing` | 옮김/부분 | `entitlements`, `seat-assignments`, `billing/rights` | `subscription_id`, `member_id`, `status` | 권리 조회 후 모듈/크레딧/좌석 렌더 |
| `settings/billing/history`| 옮김 | `payments` (`subscription_ai_portal_pay.ts:21`) | `amount_krw`, `paid_at`, `status`, `provider`, `provider_payment_id` | `useV2List('payments')` 기반 허용 열만 출력 |

---

## 4. RED → GREEN 행동 단언 검증 기록

### 4.1 첫 시험 (`w4_result.ui.test.tsx`)
- **명령**: `npx.cmd vitest run --configLoader native -c vitest.ui.config.mts src/app/[lang]/billing/__tests__/w4_result.ui.test.tsx`
- **RED 검증 (수정 전)**:
  - `BillingSuccessView`가 서버 검증 없이 URL 쿼리 파라미터(`?paymentId=forged_hack_999&amount=5000000&status=PAID`)만으로 `결제가 완료되었습니다!`를 무조건 렌더링함.
  - `AssertionError: expected <h1 …(1)>결제가 완료되었습니다!</h1> to be null` 실패 발생 확인.
- **수정**:
  - `paymentSession.ts`의 `verifyPaymentResult` 함수 구현 (`/api/v2/billing/rights` 및 `v2List('payments')` 실서버 원장 대조).
  - `BillingSuccessView.tsx`에 서버 검증 로직 연결 (미확정 시 경고 및 재확인 뷰 렌더).
- **GREEN 검증 (수정 후)**:
  - `Test Files: 1 passed (1)`, `Tests: 2 passed (2)`, `Duration: 1.22s`, `Exit Code: 0`.

### 4.2 W4 신규 UI 테스트 4종 실행 결과
- **명령**: `npx.cmd vitest run --configLoader native -c vitest.ui.config.mts src/app/[lang]/billing/__tests__ src/app/[lang]/settings/billing/__tests__`
- **결과**: `Test Files: 4 passed (4)`, `Tests: 12 passed (12)`, `Duration: 4.84s`, `Exit Code: 0`.

### 4.3 기존 빌링 단위 테스트 회귀 검증
- **명령**: `npx.cmd vitest run --configLoader native src/components/billing src/app/[lang]/settings/billing`
- **결과**: `Test Files: 7 passed (7)`, `Tests: 27 passed (27)`, `Duration: 510ms`, `Exit Code: 0`.

---

## 5. 하네스 게이트 및 정적 가드 검증 결과

| 검증 항목 | 실행 명령 | Exit Code | 결과 요약 |
| :--- | :--- | :---: | :--- |
| 타입스크립트 | `npx.cmd tsc --noEmit -p .` | 0 | 타입 오류 0건 통과 |
| i18n 무결성 | `node scripts/check_i18n.js` | 0 | 누락 키 0건 (기준선 유지) 통과 |
| KST 표준시 | `node scripts/harness/kst-guard.mjs` | 0 | KST 가드 PASS (A: 69, B: 1, C: 1) |
| 클라이언트 시크릿 | `node scripts/harness/client-secret-guard.mjs` | 0 | 번들 환경변수 및 비밀값 유출 0건 통과 |
| Direct Fetch | `node scripts/harness/direct-fetch-ratchet.mjs` | 0 | 직접 호출 파일 129개 (기준선 129개 이하) 통과 |
| Firebase 래칫 | `node scripts/harness/firebase-ratchet.mjs` | 0 | 893개 (기준선 902개 대비 9개 감소 개선) 통과 |
| Line Guard | `node scripts/harness/line-guard.mjs` | 0 | 200줄 초과 파일 0건 (기준선 0건) 통과 |
| Audit Guard | `node scripts/harness/audit-guard.mjs` | 0 | critical=0, high=0 (기준선 충족) 통과 |
| npm audit | `npm.cmd audit --omit=dev --json` | 1 | critical=0, high=0, moderate=13 (기준선 불변) |

---

## 6. 공유 파일 및 번역 C 인계 항목 (w4.b 네임스페이스)

C 레인 직렬 통합 시 `src/locales/*.json`에 반영 요청할 정적 키 및 4개 국어 번역 제안:
- `w4.b.payment_unconfirmed`: "결제 결과를 확인할 수 없습니다. 서버 원장에 등록되지 않았거나 지연되고 있습니다." (ko) / "Unable to verify payment result." (en) / "決済結果を確認できません。" (ja) / "无法确认支付结果。" (zh)
- `w4.b.verifying_payment`: "결제 승인 결과를 서버에서 확인하고 있습니다..." (ko) / "Verifying payment result with the server..." (en) / "サーバーで決済承認結果を確認しています..." (ja) / "正在向服务器确认支付结果..." (zh)
- `w4.b.refund_in_preparation`: "온라인 자동 환불 처리는 준비 중입니다. 고객센터로 문의해 주세요." (ko) / "Online automatic refunds are under preparation." (en) / "オンライン自動返金処理は準備中です。" (ja) / "线上自动退款功能准备中。" (zh)

---

## 7. Git 변경 상태 (Owns 검증)

### `git status --short`
```
 M src/app/[lang]/billing/components/useAiTokenPackages.ts
 M src/app/[lang]/billing/fail/components/BillingFailView.tsx
 M src/app/[lang]/billing/success/components/BillingSuccessView.tsx
 M src/app/[lang]/settings/billing/components/useBillingPricing.ts
 M src/app/[lang]/settings/billing/history/components/BillingHistoryContent.tsx
 M src/components/billing/RefundRequestButton.tsx
?? src/app/[lang]/billing/__tests__/
?? src/app/[lang]/billing/components/paymentSession.ts
?? src/app/[lang]/settings/billing/__tests__/
?? tests/e2e/w4/
?? REPORT_W4_B-U.md
```
- 모든 변경 및 신규 생성 파일이 계약의 `owns` 목록 내에 완벽히 일치함.
- 커밋 및 push는 계약 지침에 따라 수행하지 않음.
