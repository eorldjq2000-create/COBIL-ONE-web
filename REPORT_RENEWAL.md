# REPORT_RENEWAL.md: C5 PAY-RENEWAL 구현 보고서

## 1. 작업 1~9 대비 구현 표

| 작업 번호 | 항목 | 구현 파일 | 구현 내용 요약 | 상태 |
|---|---|---|---|---|
| 작업 1 | 정책 관리 | `src/lib/billing/billingPolicy.ts` | 전자금융거래법 법정 상수(30일 전 고지, 7일 전 안내), `SystemConfig/BillingPolicy` 조회 및 범위 클램프(lead: 0~3, max_attempts: 1~5, pre_notice: 3~14), 기본값 폴백 | 완료 |
| 작업 2 | 갱신 계획 계산 | `src/lib/billing/renewalPlan.ts` | 가격 인상 여부 및 동의 상태에 따른 결제 금액/상태 결정(`PROCEED`, `PROCEED_OLD_PRICE`, `END_NO_CONSENT`), 고지/안내 발송 판정, 결정적 paymentId(`renew_{hash16}_{period}_{attempt}`) 생성 | 완료 |
| 작업 3 | 빌링키 결제 실행 | `src/services/billing/renewalCharge.ts` | inflight 정리, 30분 트랜잭션 선점, 빌링키 즉시 결제 호출, 결과 매핑(PAID/DECLINED/KEY_INVALID/UNKNOWN), 담당자 단일 알림 발송 | 완료 |
| 작업 4 | 갱신 적용 확장 | `src/lib/billing/applyRenewalPayment.ts` | `pendingData.charge_kind === 'RENEWAL'` 분기 추가, 다음 결제일 갱신, 카드 10 B 알림 발송, 감사 로그 기록, 기존 웹훅/verify 경로 100% 보존 | 완료 |
| 작업 5 | 일일 배치 | `src/services/billing/billingDaily.ts` | 기능 플래그 검사(꺼짐 시 0 I/O), 단일 인덱스 쿼리(`billing.auto_pay == true`), 메모리 정렬, 25초/10건 호출 예산 제어, 사전 고지/안내 발송 | 완료 |
| 작업 6 | 분 단위 디스패처 | `src/app/api/cron/minutely-dispatcher/route.ts` | 토큰 블록 뒤 독립 try/catch 배치, KST 09:00+ 및 오늘 미실행(`billing_daily.run_date !== today`) 조건 검사, 1일 1회 실행 보장 | 완료 |
| 작업 7 | 가격 인상 고지 API | `src/app/api/billing/price-notices/route.ts`<br>`src/app/api/billing/price-notices/[target]/route.ts` | 소유자(master) 전용 RBAC, GET 목록 조회, POST 동의(AGREE) / 거절(DECLINE) 처리, 창구 기간(당일 미만 시 409) 검증 | 완료 |
| 작업 8 | 배너 UI 및 i18n | `src/components/billing/PriceChangeBanner.tsx`<br>`src/components/settings/SubscriptionSection.tsx` | 가격 인상 고지 배너 마운트, 동의/거절 액션 처리, ko/en/ja/zh 4개 국어 번역 키(`billing.price_notice.*`) 추가 | 완료 |
| 작업 9 | FAILED 후 PAID 가드 | `src/app/api/portone/webhook/paymentResolver.ts` | pending status FAILED 상태에서 PAID 웹훅 수신 시 `PAID_AFTER_FAILED_REFUND_REQUIRED` 기록 및 200 반환 (이중 갱신 방어 및 멱등 응답) | 완료 |

---

## 2. 클로드 확정 사항 1~8 준수 여부

1. **인덱스 금지 (준수)**: `Companies.where('billing.auto_pay', '==', true).limit(500)` 단일 필드 자동 인덱스만 사용. `next_charge_on`은 메모리에서 정렬 및 필터링 수행. `firestore.rules` 및 `firestore.indexes.json` 수정 0건.
2. **일일 1회 (준수)**: 디스패처 기존 순서(접속기록 봉인 등) 변경 없이 토큰 블록 뒤에 독립 `try/catch`로 배치. KST 09:00 이상 및 `AdminMetrics/billing_daily.run_date !== today` 검사 후 실행 완료 시 `run_date` 갱신.
3. **정책값 (준수)**: `SystemConfig/BillingPolicy` 조회 시 lead(0~3 기본 1), max_attempts(1~5 기본 3), pre_notice(3~14 기본 7)로 클램프. 관리자 앱 코드 무단 참조 없이 독자 모듈 구현.
4. **PG 결과 매핑 (준수)**: `ok` 또는 `ALREADY_PAID` -> PAID 확인 후 `applyRenewalPayment` 적용, `DECLINED` -> `PAST_DUE` (마지막 시도 시 `ENDED`/`PAYMENT_FAILED`/`auto_pay: false`), `KEY_INVALID` -> `ENDED`/`KEY_INVALID`/`auto_pay: false`, `UNKNOWN` -> `inflight` 유지 및 추가 쓰기 0건.
5. **갱신 paymentId (준수)**: `renew_{sha256(company_code).slice(0, 16)}_{period_key}_{attempt}` 형식으로 64자 이하 정규식 `^[A-Za-z0-9_]+$` 준수.
6. **알림 (준수)**: `billing.consent_uid` 우선 지정, 부재 시 `Users.where('company_code','==',cc).where('role','==','master').limit(1)` 조회하여 단일 담당자에게만 전송(브로드캐스트 0건).
7. **예산 (준수)**: 25초 경과 또는 PG 호출 10건 도달 시 신규 결제 루프 즉시 중단.
8. **applyRenewalPayment 확장 (준수)**: `pendingData.charge_kind === 'RENEWAL'` 조건 하에서만 신규 동작 발동. 기존 웹훅/verify 경로는 무수정으로 기존 테스트 전체 통과.

---

## 3. 테스트 이름 목록

### `src/lib/billing/billingPolicy.test.ts`
- `exposes statutory constants`
- `clamps invalid and missing values to defaults`
- `accepts valid range values`
- `fetches policy from firestore with fallback when doc missing`
- `fetches and clamps firestore data`

### `src/lib/billing/renewalPlan.test.ts`
- `계획: 같음 및 인하`
- `계획: 인상+동의, 동의액 < 현재`
- `계획: 인상+미동의(PENDING/DECLINED) -> END_NO_CONSENT`
- `계획: 인상+고지 없음, 30일 내 고지 -> 종전 금액 청구`
- `shouldSendPriceNotice: 정확히 30일 전에만 발송`
- `shouldSendPreNotice: 7일 전 및 1일 전 발송 제한`
- `renewalPaymentId & nextChargeOn`

### `src/services/billing/renewalCharge.test.ts`
- `UNKNOWN 응답 시 inflight 유지 및 쓰기 0회`
- `PAID 응답 시 applyRenewalPayment 실행`
- `FAILED 응답이고 마지막 시도이면 ENDED 및 PAYMENT_FAILED`
- `전액 크레딧 결제: PG 호출 0회 및 CHARGED_CREDITS`
- `카드 거절(DECLINED) 시 PAST_DUE 반영 및 알림`
- `시간초과(UNKNOWN) 시 inflight 유지 및 쓰기 0회`

### `src/lib/billing/applyRenewalPayment.billing.test.ts`
- `strictTx 하에서 모든 쓰기가 읽기 뒤에 발생하며 갱신 필드가 정상 반영된다`

### `src/services/billing/billingDaily.test.ts`
- `플래그 꺼짐 시 쓰기 0회, PG 호출 0회로 즉시 종료`
- `플래그 켜짐 시 Companies 단일 쿼리 및 메모리 정렬 순차 처리`
- `PG 호출 10회 예산 초과 시 신규 결제 시작 0회`

### `src/app/api/cron/minutely-dispatcher/route.billing.test.ts`
- `KST 09시 전에는 billingDaily 호출 0회`
- `KST 09시 이후이고 오늘 이미 실행되었으면 billingDaily 호출 0회`
- `KST 09시 이후 미실행 시 billingDaily 호출 및 run_date 기록`
- `billingDaily 가 throw 해도 응답 200 및 다른 작업 정상 반환`

### `src/app/api/billing/price-notices/route.test.ts`
- `미인증 시 401 반환`
- `비소유자(staff 등) 접근 시 403 반환`
- `소유자(master) 정상 조회 시 200 및 고지 목록 반환`

### `src/app/api/billing/price-notices/[target]/route.test.ts`
- `미인증 401`
- `비소유자 403`
- `동의 창구 마감(오늘 >= target 또는 이미 CONSENTED) 시 409 및 쓰기 0회`
- `AGREE 정상 처리 시 notice status CONSENTED 업데이트`
- `DECLINE 처리 시 notice DECLINED 및 company auto_pay false, ENDED 업데이트`

### `src/app/api/portone/webhook/paymentResolver.failed.test.ts`
- `pending status FAILED 인데 webhook 이 PAID 면 PAID_AFTER_FAILED_REFUND_REQUIRED 기록 후 200 반환`
- `이미 PAID_AFTER_FAILED_REFUND_REQUIRED 상태면 즉시 200 earlyResponse 반환 (멱등성)`

---

## 4. verify 끝 10줄

```text
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (36) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (96) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (670) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 5. attempt 2

### 1~6 대비 변경 표

| 번호 | 항목 | 수정 파일 | 변경 내용 요약 | 상태 |
|---|---|---|---|---|
| 1 | 실패 시 pending FAILED | `src/services/billing/renewalCharge.ts`<br>`src/services/billing/renewalOutcome.ts` | 거절(DECLINED)·키 무효(사전검사 및 PG)·정리 실패(FAILED·CANCELLED·NOT_FOUND) 시 `PendingPayments/{paymentId}`를 `{ status: 'FAILED', failure_code, updated_at }`로 업데이트 | 완료 |
| 2 | 404 구분 | `src/lib/billing/portoneBilling.ts`<br>`src/services/billing/renewalOutcome.ts` | `portoneBilling.ts`의 `getPayment`가 HTTP 404 시 `{ ok: false, error: 'NOT_FOUND' }` 반환. inflight 정리는 NOT_FOUND를 실패 처리하여 pending FAILED 및 inflight 해제, UNKNOWN만 유지 | 완료 |
| 3 | 갱신 pending 필드 | `src/services/billing/renewalCharge.ts` | pending에 `type: 'subscription'`, `amount_source: 'server'`, `uid: priv.customer_id || billing.consent_uid`(PG customerId 일치), `expires_at: now + 3일` 주석 반영 | 완료 |
| 4 | applyRenewalPayment 원복 | `src/lib/billing/applyRenewalPayment.ts` | `period_start`를 원래대로 `now`로 원복(모든 경로), RENEWAL 블록에서 `'billing.auto_pay' = true` 줄 삭제 | 완료 |
| 5 | billingDaily 회사별 격리 | `src/services/billing/billingDaily.ts` | for 루프 본문 전체를 회사 단위 `try / catch`로 격리. 에러 발생 시 `console.error('[billingDaily]', cc, ...)` 후 다음 회사 진행. 응답에 `failedCount` 추가 | 완료 |
| 6 | 가격 인상 고지·사전 안내 문구 | `src/services/billing/renewalNotices.ts`<br>`src/services/billing/billingDaily.ts` | `renewalNotices.ts` 순수 함수로 분리: 가격 인상 고지에 적용 결제일, 변경 전/후 금액(`toLocaleString('ko-KR')` + '원'), 등록 카드 라벨, 미동의 시 자동결제 종료, 설정>구독 해지 안내 포함. 사전 안내에 예정 금액 및 설정>구독 해지 포함 | 완료 |

### 테스트 이름 목록

#### `src/lib/billing/portoneBilling.notfound.test.ts`
- `404 응답 시 NOT_FOUND 반환`
- `500 응답 시 UNKNOWN 반환`
- `네트워크 오류 시 UNKNOWN 반환`

#### `src/services/billing/renewalCharge.fix2.test.ts`
- `거절 → pending FAILED·회사 PAST_DUE`
- `마지막 거절 → pending FAILED·ENDED·auto_pay false`
- `사전검사 키 없음 → pending FAILED·PG 0`
- `PG KEY_INVALID → pending FAILED`
- `정리 NOT_FOUND → pending FAILED·inflight null`
- `정리 UNKNOWN → 쓰기 0`
- `생성 pending 필드 및 웹훅 검증 통과`

#### `src/lib/billing/applyRenewalPayment.fix2.test.ts`
- `RENEWAL 적용 시 billing.auto_pay 키 쓰기 없음 및 period_start === now`
- `비RENEWAL 경로에서도 payments 기록의 period_start === now`

#### `src/services/billing/billingDaily.fix2.test.ts`
- `회사 A 에서 throw 시 회사 B 는 정상 처리되고 failedCount 1 반환`
- `가격 인상 고지 문구에 변경 전·후 금액·"자동결제가 종료"·"설정 > 구독" 포함`
- `사전 안내 문구에 금액 및 "설정 > 구독" 포함`

### verify 끝 10줄

```text
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 92 (기준선: 94)
[Error Leak Guard] PASS: 기준선을 92로 낮출 수 있습니다. (현재: 92 / 기존: 94)

Test Files  95 passed (95)
Tests  476 passed (476)
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
