# REPORT_CF1: 실데이터 현금흐름 예측 (CF1)

## 1. PLAN 1~4 항목 대비 표

| 항목 | 계획 요구사항 | 구현 내용 | 결과 |
|---|---|---|---|
| **1. 순수 함수** (`cashFlowInputs.ts`) | • 은행 계좌 합산 (is_deleted 제외, 유한수만 합, 0개시 missing)<br>• AR: SALE 잔액 > 0, dueDate=발생일+arDays(연체시 today 당김 및 overdueInflow 합산, 발생일 없으면 today+arDays)<br>• AP: PURCHASE 동일, category 'PURCHASE', overdueOutflow 합산<br>• 대변(수금/지급/반품) 미상계 및 counts 집계 | `buildCashFlowInputs` 구현 완료 (180줄) | 통과 |
| **2. API** (`route.ts`) | • `GET /api/finance/cash-flow/forecast`<br>• canViewFinance 조회 권한 검증 (403)<br>• days (30/60/90), arDays/apDays (0~180) 검증 (400)<br>• 은행/AR/AP 컬렉션 limit 2000 조회 및 `truncated` 반환<br>• 기존 POST 유지 | `GET` 핸들러 추가 완료, 기존 `POST` 완전 보존 (165줄) | 통과 |
| **3. 화면 패널** (`CashFlowForecastPanel.tsx`) | • 회수/지급 가정 일수 입력 + '가정' 배지 + 일괄 가정 안내 문구<br>• 30/60/90일 예상 잔액 카드, 최저 잔액/도달일<br>• 부족 위험 경고(부족액), 연체 채권/채무 금액 표시<br>• 기초 현금 0원 계좌 미등록 경고<br>• 잔액 변동일 기준 표 (최대 30행)<br>• 로딩/오류 표시 및 통화 천 단위 구분 | `CashFlowForecastPanel` 구현 완료 (192줄, 다국어 i18n 전면 적용) | 통과 |
| **4. 화면 삽입** (`TreasuryDashboardContent.tsx`) | • 자금 관리 대시보드 내 패널 삽입 (1~2줄) | `<CashFlowForecastPanel />` 삽입 완료 (127줄) | 통과 |

## 2. 신규 테스트 항목

### `src/lib/finance/cashFlowInputs.test.ts` (6 passed)
1. `계좌 합·삭제 제외·계좌 0 → missing`
2. `AR 잔액(allocated 반영)·완납 제외`
3. `연체 당김·overdue 합`
4. `발생일 없음 → today+arDays`
5. `AP category PURCHASE 및 연체 당김`
6. `대변 미상계 (수금/지급/반품은 차변을 상계하지 않고 카운트만)`

### `src/app/api/finance/cash-flow/forecast/route.cf1.test.ts` (5 passed)
1. `권한 없음 403`
2. `days 45 → 400`
3. `arDays 181 → 400`
4. `정상 응답 키`
5. `truncated: 컬렉션 데이터 2000건 이상 시 truncated: true`

## 3. verify 검증 최종 출력 (끝 10줄)

```
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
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
