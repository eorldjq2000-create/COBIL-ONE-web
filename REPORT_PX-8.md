# REPORT: PX-8a 서버 사용량 API 및 배송조회 응답 보강

## 1. 개요 및 분할 범위
- **계약**: PX-8a (서버 사용량 API 및 지금 조회 응답 필드 보강)
- **클로드 검수 결정(10-10) 반영**:
  - 초안 분할 경계에 따라 본 배치는 서버 측 (A. `GET /api/usage/monthly` 및 B. 지금 조회 응답 `charged_coins`, `fair_use`)을 완결함.
  - 화면 UI 및 다국어(C)는 후속 계약 `PX-8b`로 이관.

## 2. 작업 내역 및 수정 파일 목록 (`owns` 대조)
수정 및 생성된 모든 파일은 `owns` 목록 내에 엄격히 포함됩니다:

### 수정 파일 (3개)
1. `src/lib/subscription/apiModuleGate.ts`
   - `/api/usage`: 'EXEMPT' 1줄 등록 (EXEMPT 블록)
2. `src/services/logistics/trackingCharge.ts`
   - `fairUse: FairUse` 필드 추가, `planTrackingCharge` 3개 반환에 `fairUse` 추가
   - `executeTrackingRefresh` 재생 응답 및 병합 완료 성공 응답에 `...chargeView(chargeRes, refundedAll)` 추가 (185줄 → 191줄, 199줄 이하 준수)
3. `src/app/api/logistics/shipments/[id]/tracking-refresh/route.ts`
   - 60초 캐시 응답에 `charged_coins: 0, fair_use: null` 2개 필드 추가 (수동 모드 응답 불변)

### 신규 파일 (10개)
1. `src/lib/subscription/apiModuleGate.usage.test.ts` (모듈 게이트 면제 검증)
2. `src/lib/usage/usageMonthWindow.ts` (12개월 창 순수 유틸)
3. `src/lib/usage/usageMonthWindow.test.ts` (월 ID 검증, 이동, 12개월 윈도우 검증)
4. `src/services/usage/usageMonthlyView.ts` (월별 사용량 빌드 및 Firestore 읽기 서비스)
5. `src/services/usage/usageMonthlyView.test.ts` (a~l 12개 시나리오 전수 검증)
6. `src/app/api/usage/monthly/route.ts` (GET 엔드포인트: 인증/권한 판정, full/tracking 스코프, 캐시 헤더)
7. `src/app/api/usage/monthly/route.test.ts` (인증 실패, 권한별 스코프, 에러 은닉, 캐시 헤더 검증)
8. `src/services/logistics/trackingChargeView.ts` (FairUse 및 chargeView 순수 유틸)
9. `src/services/logistics/trackingChargeView.test.ts` (FairUse/chargeView 순수 로직 검증)
10. `src/services/logistics/trackingCharge.fields.test.ts` (executeTrackingRefresh a~h 응답 필드 전수 검증)
11. `src/app/api/logistics/shipments/[id]/tracking-refresh/route.fields.test.ts` (60초 캐시 응답 필드 및 수동모드 검증)

## 3. 핵심 파일 라인 수 변화 및 200줄 래칫
- `src/services/logistics/trackingCharge.ts`: 185줄 → 191줄 (전/후 +6줄, 199줄 이하 준수)
- `src/app/[lang]/orders/shipments/components/WaybillModal.tsx`: 199줄 유지 (화면 PX-8b 대상)
- `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts`: 199줄 유지 (화면 PX-8b 대상)
- 신규 작성된 모든 서비스/테스트 파일 200줄 이하 엄격 준수 (`line-guard.mjs` PASS: 기준선 28개 유지)

## 4. 로케일 및 사전 안내 정책
- **추가한 t() 키 개수**: 서버 A·B 배치로 0개 (화면 C / PX-8b에서 일괄 추가)
- **사용량 조회 실패 시 안내 정책**: 클로드 검수 결정 1번에 따라 "요금 확인에 실패했습니다. 계속하면 요금이 부과될 수 있습니다" 확인 토스트로 화면(PX-8b)에서 구현 예정. 서버 API는 `UsageViewError` 시 400 `INVALID_MONTH`, 기타 에러 시 오류 원문 비노출 500 반환.

## 5. `verify` 실행 결과 및 출처
`verify` 전체 파이프라인 exit code: 0

```text
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 987 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)

> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 8419
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (101) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (659) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
grep: src/components/settings/usage: No such file or directory
grep: src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.ts: No such file or directory
grep: src/app/[lang]/orders/shipments/components/parcel/confirmChargeToast.ts: No such file or directory
=== VERIFY PASSED WITH EXIT 0 ===
```
