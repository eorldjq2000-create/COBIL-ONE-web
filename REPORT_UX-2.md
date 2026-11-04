# REPORT_UX-2.md

## 1. 수정 파일과 owns 대조 (Modified Files vs OWNS)

### 수정된 파일 (16개 `.tsx` + 1개 리포트)
- [x] `src/app/[lang]/mobile/dashboard/components/MobileAiBriefingBanner.tsx` (₩ -> 원)
- [x] `src/app/[lang]/mobile/dashboard/components/MobileFinanceKpiCards.tsx` (₩ -> 원)
- [x] `src/app/[lang]/orders/shipments/new/components/ShipmentsNewContent.tsx` (₩ -> 원)
- [x] `src/components/finance/AnalyticsChartContent.tsx` (₩ -> 원)
- [x] `src/components/sales/frames/SalesShipmentFrame.tsx` (₩ -> 원)
- [x] `src/components/sales/frames/crm/CrmLeadsTab.tsx` (₩ -> 원)
- [x] `src/components/sales/frames/crm/CrmOpportunitiesTab.tsx` (₩ -> 원)
- [x] `src/components/layout/BlockedScreen.tsx` (라우터 우회 이동 확인 및 전체 새로고침 사유 주석 보강)
- [x] `src/app/[lang]/dashboard/components/DashboardContent.tsx` (로그아웃 전체 새로고침 사유 주석 보강)
- [x] `src/components/production/RoutingBypassModal.tsx` (`useLocalizedRouter().push`로 교체)
- [x] `src/components/documents/CompanySealBox.tsx` (alt="Company Seal" -> alt={t('회사 직인')})
- [x] `src/components/documents/DocumentCompanyHeader.tsx` (alt="Logo" -> alt={t('회사 로고')})
- [x] `src/components/finance/journal/JournalEntryImageModal.tsx` (alt="Zoomed Receipt" -> alt={t('영수증 원본')})
- [x] `src/components/finance/tax/TaxOcrPreviewPane.tsx` (alt="Preview" -> alt={t('미리보기')})
- [x] `src/components/approval/components/ApprovalStampSignSelector.tsx` (alt={`${userName} 도장`} -> alt={t('전자 직인')})
- [x] `src/components/workflow/WorkflowApprovalStampBox.tsx` (alt={`${step.approver_name} 도장`} -> alt={t('전자 직인')})
- [x] `REPORT_UX-2.md`

### 계획서 및 프롬프트 지침에 따라 유지/제외된 파일
- `src/app/[lang]/(dashboard)/analytics/**` 및 `src/lib/ai/financialPredictor.ts`:
  - 현재 `SEC12 G5` 서브에이전트가 작업 중이므로 충돌 방지를 위해 의도적으로 건드리지 않음 (지침 준수).
- `src/lib/bank/bankRowNormalize.ts` & `src/app/api/finance/journal/ocr/ocrConfig.ts`:
  - 엑셀 및 OCR 원문 파싱용 정규식/프롬프트(`[,\s원₩\+]`)이므로 계획서 명세대로 유지.
- `src/lib/trade/tradeAmounts.ts` & `src/lib/trade/compareWithLc.ts`:
  - 입력 통화 정규화(`WON` / `₩` -> `KRW`) 로직이며 화면 출력이 아니므로 유지.
- `src/components/dashboard/Mascot3D.tsx` & `src/components/trade/ReviewSplit.tsx`:
  - 선행 커밋에서 이미 다국어 `alt`(`t('코빌원 마스코트')`, `t('서류 쪽 {p}')`)가 적용되어 있어 유지.
- `src/app/api/hr/staff-invites/[id]/reissue/route.ts` & `src/app/api/hr/staff-invites/import/route.ts`:
  - Firestore 회사 문서(`Companies/{company_code}`) 및 초대 레코드에 `language` 필드가 존재하지 않아 계획서 명세에 따라 수정하지 않고 `/ko` fallback 유지.
- `src/locales/ko.json` 및 `scripts/harness/baseline.json`:
  - 서브에이전트 수정 금지 규칙 준수 (신규 키는 아래 목록에 기재).

---

## 2. 신규 한국어 번역 키 목록 (Orchestrator 반영 필요)

오케스트레이터가 `src/locales/ko.json`에 추가할 신규 키:
```json
{
  "원": "원",
  "예상 택배 운임": "예상 택배 운임",
  "회사 직인": "회사 직인",
  "회사 로고": "회사 로고",
  "전자 직인": "전자 직인"
}
```
*(참고: `"영수증 원본"`, `"미리보기"` 등은 이미 `ko.json`에 등록되어 있어 기존 키를 재사용함)*

---

## 3. verify 실제 출력 및 exit code

### 3.1 ESLint (수정된 16개 파일 대상)
- **명령어**:
  `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/app/[lang]/mobile/dashboard/components/MobileAiBriefingBanner.tsx src/app/[lang]/mobile/dashboard/components/MobileFinanceKpiCards.tsx src/app/[lang]/orders/shipments/new/components/ShipmentsNewContent.tsx src/components/finance/AnalyticsChartContent.tsx src/components/sales/frames/SalesShipmentFrame.tsx src/components/sales/frames/crm/CrmLeadsTab.tsx src/components/sales/frames/crm/CrmOpportunitiesTab.tsx src/components/layout/BlockedScreen.tsx src/app/[lang]/dashboard/components/DashboardContent.tsx src/components/production/RoutingBypassModal.tsx src/components/documents/CompanySealBox.tsx src/components/documents/DocumentCompanyHeader.tsx src/components/finance/journal/JournalEntryImageModal.tsx src/components/finance/tax/TaxOcrPreviewPane.tsx src/components/approval/components/ApprovalStampSignSelector.tsx src/components/workflow/WorkflowApprovalStampBox.tsx`
- **출력**: (경고 및 오류 없음)
- **Exit Code**: `0`

### 3.2 Vitest (대상 디렉토리 테스트)
- **명령어**:
  `npx.cmd vitest run src/lib/bank src/lib/trade src/app/api/hr/staff-invites src/app/api/finance/journal`
- **출력 끝 10줄**:
```text
 ✓ src/app/api/finance/journal/status/route.lock.test.ts (1 test) 10ms
 ✓ src/app/api/finance/journal/batch/route.test.ts (2 tests) 9ms
 ✓ src/app/api/finance/journal/reverse/route.authorder.test.ts (2 tests) 10ms

 Test Files  67 passed (67)
      Tests  468 passed (468)
   Start at  15:57:45
   Duration  9.95s (transform 5.99s, setup 0ms, import 94.86s, tests 1.68s, environment 13ms)
```
- **Exit Code**: `0`

### 3.3 Line Count 검증
- 모든 수정 대상 `.tsx` 파일 라인 수 <= 192 (199 라인 가드 규칙 100% 통과)

---

## 4. 못 한 것 (Unfinished Items)
- 없음 (계획된 모든 항목 완료)

## 5. 발견했으나 안 고친 것 (Discovered but Not Fixed)
- `src/app/[lang]/(dashboard)/analytics/AnalyticsAreaChart.tsx` (2곳) 및 `src/app/[lang]/(dashboard)/analytics/components/AnalyticsContent.tsx` (3곳)의 `₩` 표기:
  - `SEC12 G5` 서브에이전트가 해당 디렉토리를 작업 중이므로 프롬프트 지침에 따라 충돌 방지를 위해 건드리지 않음.
- `src/components/settings/CompanyProfileSection.tsx` (`alt="Logo"`, `alt="Seal"`) 및 `src/components/user/DigitalStampUploaderModal.tsx` (`alt="Nukki Stamp Preview"`):
  - UX-2 `owns` 명세 밖이므로 strict owns 규칙에 따라 수정하지 않음.
