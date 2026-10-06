# REPORT_AUTOPAY_UI.md

## 작업 1~6 대비 구현 표

| 작업 | 항목 | 대상 파일 | 구현 세부 사항 |
|---|---|---|---|
| 작업 1 | 전역 기능 플래그 | `src/contexts/FeatureFlagContext.tsx` | 상태에 `isAutoPayReady` 추가. 회사별 문서가 아닌 `SystemSettings/FeatureFlags` 전역 문서에서만 읽도록 격리 (기본값 false). |
| 작업 2 | 자동결제 동의 UI | `src/components/billing/AutoPayConsentSection.tsx` | props(`value`, `onChange`, `autoAgreed`, `onAutoAgreedChange`, `monthlyAmount`). 라디오 2종('auto'/'once') 제공. 'auto' 선택 시 제9조③ 4개 고지 항목(주기/예상일, 금액, 자동청구 사실, 해지 규정) 및 별도 동의 체크박스 렌더링. 4개 국어 i18n 적용. |
| 작업 3 | 체크아웃 동의 통합 | `src/components/billing/CheckoutConsentBox.tsx` | `CheckoutConsent`에 `payMethod`, `autoAgreed`, `refundAgreed` 추가. `isAutoPayReady && NEXT_PUBLIC_PORTONE_BILLING_CHANNEL_KEY` 둘 다 참일 때만 렌더. 'auto' 선택 시 `autoAgreed` 미체크면 `agreed`를 false로 계산하여 결제 버튼 비활성화. |
| 작업 4 | 빌링키 발급 & 복귀 훅 | `src/app/[lang]/settings/billing/components/useAutoPayCheckout.ts` | `run(paymentId, customer)` 구현: 사전 `sessionStorage['cobil_autopay_pending']` 저장, `window.PortOne.requestIssueBillingKey` 호출, 응답 `code` 시 실패 토스트 및 스토리지 삭제, `billingKey` 시 activate 호출 및 `auto_pay_registered === false` 토스트 처리. `resumeFromRedirect()` 모바일 리다이렉트 복귀 처리 및 window.PortOne 타입 확장. |
| 작업 5 | 결제 액션 연동 | `src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts` | prepare-subscription 성공 후 `consent.payMethod === 'auto'` 시 `await autoPay.run(prepareData.paymentId, ...); return;` 분기 연결. 기존 일반 결제 및 크레딧 경로 보존. 총 197줄(200줄 이하) 유지. |
| 작업 6 | 구독 관리 자동결제 상태 | `src/components/billing/AutoPayStatus.tsx`<br>`src/components/settings/SubscriptionSection.tsx` | `isAutoPayReady` 거짓 시 렌더 생략. `GET /api/billing/auto-pay` 결과 표시. 켜짐 시 해지 확인 모달(`<ModalPortal>` 준수) -> `/api/portone/cancel`. 꺼짐 + `has_active_billing_key` 시 재개 안내 및 약관 동의 체크 후 `/api/portone/resume` 호출. SubscriptionSection에 1줄 삽입(188줄 유지). |

## 테스트 이름

### 1. `src/app/[lang]/settings/billing/components/useAutoPayCheckout.test.ts`
- `플래그 꺼짐 -> 발급 호출 0`
- `미동의 -> 발급 0`
- `발급 응답 code -> activate 0, sessionStorage 삭제`
- `성공 -> activate 1회, body.paymentId 가 prepare ID 그대로 및 consent.version 일치`
- `auto_pay_registered false -> 안내 토스트`
- `resumeFromRedirect: 쿼리 billingKey + 저장 pending -> activate 1회, 저장 없음 -> 0`

### 2. `src/components/billing/AutoPayConsentSection.test.tsx`
- `기본 once: 4항목 및 별도 체크박스가 렌더링되지 않는다`
- `auto 선택 시 4항목 렌더 + 체크박스 기본 해제`
- `채널 키 없으면 CheckoutConsentBox 에 섹션 없음`
- `auto + 미체크 -> agreed false (결제 버튼 비활성 상태 유지)`

## verify 끝 10줄

```text
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (36) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (96) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (670) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## attempt 2

### 변경 3줄 요약
1. `useAutoPayCheckout.ts`: `isAutoPayReady`를 옵션 기본값으로 받지 않고 `useFeatureFlags()` 훅에서 동적으로 직접 읽도록 수정하여 플래그 꺼짐 시 `run` 및 `resumeFromRedirect` 동작 차단. `useEffect(() => { resumeFromRedirect(); }, [])`를 추가하여 컴포넌트 마운트 시 리다이렉트 복귀를 자동 시도하고 쿼리의 `billingKey`·`code`를 `window.history.replaceState`로 제거.
2. `useAutoPayCheckout.test.ts` & `useBillingPaymentActions.test.ts`: `useFeatureFlags()` 훅을 목(mock) 처리하여 기존 테스트 호환성 유지.
3. `useAutoPayCheckout.wiring.test.ts`: 마운트 시 쿼리 billingKey + sessionStorage pending 수신 시 activate 1회 호출 및 쿼리 파라미터 제거 동작 검증 wiring 테스트 신규 작성.

### verify 끝 10줄

```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-c4b

 Test Files  3 passed (3)
      Tests  15 passed (15)
   Start at  05:50:59
   Duration  472ms (transform 167ms, setup 0ms, import 359ms, tests 150ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

