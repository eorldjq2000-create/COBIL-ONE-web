# REPORT: PX-8 택배 사용량 카드 + 사용량 API + 지금 조회 코인 안내 (PX-8a & PX-8b 완료)

## 1. 개요 및 실행 요약
- **계약**: PX-8 (PX-8a 서버 사용량 API 및 배송조회 응답 보강 + PX-8b 화면 UI / 다국어 / 사전 안내 토스트)
- **클로드 검수 결정(10-10) 반영**:
  1. **사전 안내 토스트**: [조회][취소] 15초 sonner 토스트 (`confirmChargeToast`). 사용량 조회가 실패(403, 네트워크 에러, 파싱 이상)하더라도 무단 진행하지 않고 '요금 확인에 실패했습니다. 계속하면 요금이 부과될 수 있습니다' 토스트를 띄워 사용자 확인을 거치도록 엄격 적용.
  2. **권한 체계**: 설정 사용량 카드 전체(`view: 'full'`)는 master/admin/설정 관리 권한자에게만 표시, 창고 쓰기 권한자는 배송 조회 1줄(`view: 'tracking'`) 스코프. 카드 자체는 `view === 'full'` 일 때만 노출.
  3. **분할 디스패치**: PX-8a(서버 A·B) 완료에 이어 PX-8b(화면 C) 순수 로직 및 UI 연동 완결.

## 2. 작업 내역 및 수정 파일 목록 (`owns` 대조)
수정 및 생성된 모든 파일은 `owns` 목록 내에 엄격히 포함됩니다:

### 서버 작업 (PX-8a 완료분)
1. `src/lib/subscription/apiModuleGate.ts` (`/api/usage`: 'EXEMPT' 등록)
2. `src/lib/subscription/apiModuleGate.usage.test.ts` (모듈 게이트 면제 검증)
3. `src/lib/usage/usageMonthWindow.ts` (12개월 창 순수 유틸)
4. `src/lib/usage/usageMonthWindow.test.ts` (월 ID 검증, 이동, 윈도우 검증)
5. `src/services/usage/usageMonthlyView.ts` (월별 사용량 빌드 및 Firestore 읽기 서비스)
6. `src/services/usage/usageMonthlyView.test.ts` (시나리오 전수 검증)
7. `src/app/api/usage/monthly/route.ts` (GET 엔드포인트: 인증/권한 판정, 캐시 헤더)
8. `src/app/api/usage/monthly/route.test.ts` (인증/권한 스코프 검증)
9. `src/services/logistics/trackingChargeView.ts` (FairUse 및 chargeView 순수 유틸)
10. `src/services/logistics/trackingChargeView.test.ts` (FairUse/chargeView 로직 검증)
11. `src/services/logistics/trackingCharge.ts` (지금 조회 응답에 fairUse 및 chargeView 싣기)
12. `src/services/logistics/trackingCharge.fields.test.ts` (응답 필드 검증)
13. `src/app/api/logistics/shipments/[id]/tracking-refresh/route.ts` (60초 캐시 응답 필드 추가)
14. `src/app/api/logistics/shipments/[id]/tracking-refresh/route.fields.test.ts` (캐시 응답 검증)

### 화면 및 클라이언트 작업 (PX-8b 완료분)
15. `src/lib/usage/trackingRefreshNotice.ts` (새 송장 산출 및 예상 코인 계산 순수 로직)
16. `src/lib/usage/trackingRefreshNotice.test.ts` (새 송장 및 server planUsage 일치 검증)
17. `src/components/settings/usage/usageView.logic.ts` (사용량 응답 파서, 월 라벨, 네비게이션, 라인 포매터)
18. `src/components/settings/usage/usageView.logic.test.ts` (엄격 파싱 및 라인 포맷팅 검증)
19. `src/components/settings/usage/useUsageMonthly.ts` (seqRef/aliveRef 기반 비동기 경합 방지 훅)
20. `src/components/settings/usage/UsageMonthlyCard.tsx` (W9 와이어프레임 카드: 월 전환, 스켈레톤, 빈 상태, 에러 재시도)
21. `src/components/settings/usage/usageLocales.test.ts` (추출된 모든 키의 4개 국어 및 플레이스홀더 일치 검증)
22. `src/components/settings/tabs/WorkspaceTabContent.tsx` (IntegrationCenterCard 하단에 UsageMonthlyCard 2줄 마운트)
23. `src/app/[lang]/orders/shipments/components/parcel/confirmChargeToast.ts` (sonner 토스트 1회 확정 settlement 래퍼)
24. `src/app/[lang]/orders/shipments/components/parcel/confirmChargeToast.test.ts` (action/cancel/dismiss 경합 및 문구 검증)
25. `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.ts` (사전 사용량 확인 -> 확인 토스트 -> POST -> 결과 토스트 오케스트레이션)
26. `src/app/[lang]/orders/shipments/components/parcel/runTrackingRefresh.test.ts` (15개 시나리오 전수 검증)
27. `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts` (runTrackingRefresh 위임으로 슬림화)
28. `src/app/[lang]/orders/shipments/components/WaybillModal.tsx` (runTrackingRefresh 위임으로 슬림화)
29. `src/locales/ko.json` (18개 신규 키 추가)
30. `src/locales/en.json` (21개 신규 키 추가)
31. `src/locales/ja.json` (21개 신규 키 추가)
32. `src/locales/zh.json` (21개 신규 키 추가)

## 3. 핵심 파일 라인 수 변화 (전/후)
- `src/services/logistics/trackingCharge.ts`: 185줄 -> 191줄 (199줄 이하 준수)
- `src/app/[lang]/orders/shipments/components/WaybillModal.tsx`: 200줄 -> 192줄 (-8줄 감소, 199줄 이하 준수)
- `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts`: 200줄 -> 195줄 (-5줄 감소, 199줄 이하 준수)
- 신규 파일 전체 200줄 이하 엄격 준수 (`line-guard.mjs` PASS: 기준선 28개 완벽 유지)

## 4. 로케일 및 사전 안내 정책
- **추가한 t() 키 개수**:
  - 타겟 5개 파일에서 추출된 총 고유 키: 25개
  - 기존 등록 키 제외 후 신규 추가: `ko.json` 18개, `en.json` 21개, `ja.json` 21개, `zh.json` 21개 (BOM 없음, CRLF 유지)
- **사용량 조회 실패 시 안내 정책**:
  - 클로드 검수 결정 1번에 따라 "요금 확인에 실패했습니다. 계속하면 요금이 부과될 수 있습니다" 확인 토스트([조회][취소])를 노출하여 사용자가 확인한 경우에만 조회를 진행하고, 취소 시 요청을 중단(CANCELLED)하도록 안전하게 처리함.

## 5. `verify` 실행 결과 및 끝 10줄
모든 게이트 exit code: 0

```text
=== [10/11] custom contract tests & line counts ===
Deleted expects: 0
WaybillModal.tsx lines: 192
useParcelIssue.ts lines: 195
trackingCharge.ts lines: 191
typeof function violations: 0
=== [11/11] locales JSON & BOM check ===
=== ALL VERIFY GATES PASSED (EXIT 0) ===
```
