# PGR35-OLDT2 작업 완료 보고서

## 1. 개요 및 요약
- **목표**: 합류 레인에서 깨진 생산 화면 시험 7건(5파일)과 관리자 CompanyLogsTab 시험 4건 정상화
- **작업 분류**:
  1. (B) 시간 초과 3건 소스 내 `t` 의존성 제거 (`MonthlyActualTab.tsx`, `QmsInstrumentsTab.tsx`, `QmsCalibrationHistory.tsx`) - 시험 파일 수정 없이 통과
  2. (C) MRP 생산지시 버튼 회귀 복구 (`MrpCreateProductionOrderButton.tsx`, `mrpResponse.ui.test.tsx`) - runId 별 멱등키 고정 헤더 전송 및 비JSON 502 에러 해석 불가 안내 문구 복구
  3. (A) 외주 모달 시험 갱신 (`subcontract.ui.test.tsx`) - '준비 중' 안내 대신 실제 폼 렌더링, 취소 시 onClose 호출, 단순 렌더 시 서버 미호출 검증
  4. (A) 관리자 로그 탭 시험 갱신 (`CompanyLogsTab.test.tsx`) - Firestore 직접 호출 대신 `/api/admin/audit-log` fetch 검증

---

## 2. 수정한 파일 목록 (owns 대조)
수정된 파일 목록 (전부 `owns` 범위 내):
- `src/components/costing/MonthlyActualTab.tsx` (owns)
- `src/components/qms/instruments/QmsInstrumentsTab.tsx` (owns)
- `src/components/qms/instruments/QmsCalibrationHistory.tsx` (owns)
- `src/app/[lang]/production/qc/__tests__/mrpResponse.ui.test.tsx` (owns)
- `src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx` (owns)
- `src/app/[lang]/production/__tests__/subcontract.ui.test.tsx` (owns)
- `apps/admin/src/components/companies/CompanyLogsTab.test.tsx` (owns)
- `REPORT_PGR35-OLDT2.md` (owns)

---

## 3. 작업별 상세 내용 및 증적

### 1) (B) 시간 초과 3건 — 시험 파일 수정 없이 소스 내 t 의존성 제거
- **수정 내용**: `MonthlyActualTab.tsx`, `QmsInstrumentsTab.tsx`, `QmsCalibrationHistory.tsx` 3개 컴포넌트에서 `const tRef = useRef(t); tRef.current = t;`를 적용하고 `useCallback` 의존성 배열에서 `t`를 제거하여 리렌더링마다 콜백이 재생성되어 발생하는 무한 재조회 및 테스트 타임아웃 문제를 해결.
- **수정 전 실패 원문**:
```text
 FAIL  src/app/[lang]/production/costing/__tests__/costing.ui.test.tsx > Production Costing UI > MonthlyActualTab: 원가 계산 버튼 클릭 시 POST /api/v2/engines/costing/run 과 Idempotency-Key 가 전송된다
Error: Test timed out in 5000ms.

 FAIL  src/app/[lang]/production/costing/__tests__/costing.ui.test.tsx > Production Costing UI > MonthlyActualTab: 엔진 응답의 _krw 를 BigInt 로 정밀도 손실 없이 계산 및 표시한다
Error: Test timed out in 5000ms.

 FAIL  src/app/[lang]/production/costing/__tests__/costingError.ui.test.tsx > MonthlyActualTab error handling > MonthlyActualTab: 원가 계산 조회 실패 시 에러를 삼키지 않고 costing-fetch-error 에 표시한다
Error: Test timed out in 5000ms.

 FAIL  src/app/[lang]/production/qc/__tests__/qmsTabs.ui.test.tsx > QMS Tabs UI (listColumns 준수 및 지어낸 필드 방지) > QmsInstrumentsTab: equipment 자원 listColumns 키만 표시하고 지어낸 필드는 노출하지 않는다
Error: Test timed out in 5000ms.

 FAIL  src/app/[lang]/production/qc/__tests__/qmsTabs.ui.test.tsx > QMS Tabs UI (listColumns 준수 및 지어낸 필드 방지) > QmsCalibrationHistory: calibrations listColumns 키만 표시하고 지어낸 필드는 노출하지 않는다
Error: Test timed out in 5000ms.

 Test Files  3 failed (3)
      Tests  5 failed | 11 passed (16)
```

- **수정 후 통과 원문**:
```text
 Test Files  3 passed (3)
      Tests  16 passed (16)
   Start at  19:06:13
   Duration  4.12s (transform 219ms, setup 0ms, import 1.17s, tests 427ms, environment 2.03s)
```

- **owns 밖 파일 동일 패턴 조사 결과**:
  `git grep -nE "useCallback\(.*\[[^]]*\bt\b[^]]*\]"` 단일 라인 정규식 기준으로는 PLAN.md 외 0건.
  멀티라인 의존성 배열 패턴(`git grep -nE "\}, \[[^]]*\bt\b[^]]*\]\);"`) 기준 전수 목록 (수정하지 않음):
  - `src/app/[lang]/finance/journal-entries/components/PostingModeSetting.tsx:48`
  - `src/app/[lang]/hr/insurances/filing/CreateBatchTargets.tsx:52`
  - `src/app/[lang]/hr/insurances/filing/CreateBatchTargets.tsx:94`
  - `src/app/[lang]/orders/components/OrdersDashboardContent.tsx:57`
  - `src/app/[lang]/orders/sales-contracts/page.tsx:58`
  - `src/app/[lang]/orders/shipments/components/ShipmentScanInspectModal.tsx:85`
  - `src/app/[lang]/orders/shipments/components/parcel/useParcelIssue.ts:162, 175, 193`
  - `src/app/[lang]/orders/trade-docs/lc/page.tsx:46, 52`
  - `src/app/[lang]/production/mrp/components/MrpRunsHistory.tsx:63`
  - `src/app/[lang]/scm/components/ScmDashboardContent.tsx:84`
  - `src/app/[lang]/settings/billing/components/BillingPageContent.tsx:107`
  - `src/app/driver/components/DriverDeliveryView.tsx:66`
  - `src/components/SCM/edi/AsnPreviewModal.tsx:38`
  - `src/components/approval/ApprovalFormManage.tsx:73`
  - `src/components/collaboration/useCollabKpis.ts:34, 75`
  - `src/components/common/ExcelPasteGridWrapper.tsx:59`
  - `src/components/finance/AnalyticsChartContent.tsx:53`
  - `src/components/production/crp/CrpContainer.tsx:84`
  - `src/components/production/forecast/ForecastContainer.tsx:92, 107`
  - `src/components/qms/modals/QmsInspectionEntryModal.tsx:65`
  - `src/components/qms/report/QmsReportModal.tsx:78`
  - `src/components/qms/tabs/QmsSpecsTab.tsx:45`
  - `src/components/sales/useSalesOrderImport.ts:87, 136`
  - `src/components/settings/useBranchIsolation.ts:42`
  - `src/components/staff/JoinDateField.tsx:53, 74`
  - `src/components/staff/hooks/useRankPermissionMatrix.ts:121`
  - `src/hooks/clients/useClientsData.ts:23`
  - `src/hooks/hr/useStaffInvites.ts:81`
  - `src/hooks/inventory/useInventoryImport.ts:18`
  - `src/hooks/purchaseOrders/useUnreceivedReport.ts:92, 166`
  - `src/hooks/useAgingChart.ts:130`
  - `src/hooks/useApprovalDashboard.ts:70`
  - `src/hooks/useBranchSwitchTransition.ts:72`
  - `src/hooks/useMasterItems.ts:17`
  - `src/hooks/useProductionRouting.ts:74`
  - `src/hooks/useShipmentCreator.ts:67`

---

### 2) (C) MRP 생산지시 버튼 회귀 복구
- **판단 사항**: BOM 자재 목록 전송과 소수 소요량 차단은 v2 생산지시가 BOM에서 자재를 서버가 결정하므로 클라이언트에서 되살리지 않는다.
- **수정 전 시험 실패 원문** (`src/app/[lang]/production/qc/__tests__/mrpResponse.ui.test.tsx`):
```text
 FAIL  src/app/[lang]/production/qc/__tests__/mrpResponse.ui.test.tsx > MRP production-order response errors and idempotency > (a) 비JSON 502 응답 — 서버 응답 해석 불가 토스트를 1회 표시하고 disabled되지 않는다
AssertionError: expected "vi.fn()" to be called with arguments: [ '서버 응답을 해석할 수 없습니다. 다시 시도하세요.' ]
Received: [ "Request failed (502)" ]

 FAIL  src/app/[lang]/production/qc/__tests__/mrpResponse.ui.test.tsx > MRP production-order response errors and idempotency > (b) 같은 runId 로 다시 시도 — 첫 POST 실패 후 재시도 시 동일한 Idempotency-Key 헤더 유지
AssertionError: expected undefined to be truthy
- Expected: true
+ Received: undefined

 FAIL  src/app/[lang]/production/qc/__tests__/mrpResponse.ui.test.tsx > MRP production-order response errors and idempotency > (c) runId 가 바뀌면 새 키 — rerender 로 runId 변경 시 새로운 Idempotency-Key 생성
AssertionError: expected undefined to be truthy
- Expected: true
+ Received: undefined

 Test Files  1 failed (1)
      Tests  3 failed | 2 passed (5)
```

- **수정 후 시험 통과 원문**:
```text
 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  19:13:01
   Duration  1.26s (transform 38ms, setup 0ms, import 217ms, tests 260ms, environment 625ms)
```

---

### 3) (A) 외주 모달 시험 갱신 (`subcontract.ui.test.tsx`)
- `SubcontractIssueModal`, `SubcontractReceiveModal`, `SubcontractSettleModal` 3종 모달에 대해:
  (a) '준비 중' 문구 부재 (`queryByText(/준비 중/) === null`)
  (b) 제목 및 필수 입력 필드(`출고일자`, `출고수량`, `입고일자`, `입고수량`, `정산일자`) 표시 검증
  (c) 취소 버튼 클릭 시 `onClose` 정확히 1회 호출 검증
  (d) 단순 모달 렌더만으로는 서버 호출 없음(`fetchMock` 0회) 검증
- **결과**: 2 passed (2) (1.46s)

---

### 4) (A) 관리자 로그 탭 시험 갱신 (`CompanyLogsTab.test.tsx`)
- `@/lib/firebase` mock에 `auth: { currentUser: null }` 지원 추가 및 `global.fetch` 모킹
- (1) 렌더 시 `GET /api/admin/audit-log?companyId=company-test-123&limit=20` 1회 호출 검증
- (2) companyId를 `company-second`로 rerender 시 마지막 요청 URL 갱신 검증
- (3) API 호출 실패 시 에러 문구 노출 검증 (기존 테스트 통과 유지)
- (4) 응답 `{ rows: [] }`일 때 "최근 관리자 변경 로그가 없습니다." 노출 검증
- (5) companyId가 빈 문자열일 때 쿼리 0회 및 안내 문구 노출 검증 (기존 테스트 통과 유지)
- (6) 토큰 유무에 따른 `Authorization` 헤더 설정 및 `limit=20` 파라미터 검증
- firestore mock 호출 0회 단언 추가
- **결과**: 6 passed (6) (720ms)

---

## 4. 시험 및 단언 수 변화 표

| 파일 경로 | 기존 시험 수 | 신규 시험 수 | 기존 expect 수 | 신규 expect 수 | 증감 여부 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `src/app/[lang]/production/qc/__tests__/mrpResponse.ui.test.tsx` | 1 | 5 | 7 | 28 | **증가 (+4 시험, +21 expect)** |
| `src/app/[lang]/production/__tests__/subcontract.ui.test.tsx` | 2 | 2 | 19 | 31 | **증가 (+0 시험, +12 expect)** |
| `apps/admin/src/components/companies/CompanyLogsTab.test.tsx` | 6 | 6 | 17 | 30 | **증가 (+0 시험, +13 expect)** |

모든 대상 시험 파일에서 시험 수 및 expect 수가 줄어들지 않고 대폭 증가하였습니다.

---

## 5. 실행 결과 원문

### 변경 대상 시험 파일 전체 실행 결과:
```text
 RUN  v4.1.12 A:/lanes/pgr35-oldt2

 Test Files  5 passed (5)
      Tests  23 passed (23)
   Start at  19:13:09
   Duration  6.34s (transform 322ms, setup 0ms, import 1.59s, tests 845ms, environment 3.15s)
```

```text
 RUN  v4.1.12 A:/lanes/pgr35-oldt2

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  19:13:20
   Duration  720ms (transform 38ms, setup 0ms, import 113ms, tests 450ms, environment 0ms)
```

### 가드 검사 결과:
- `node scripts/harness/modal-portal-guard.mjs`:
  `[Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)` (exit 0)
- `node scripts/harness/view-inline-guard.mjs`:
  `PASS view-inline guard: 0 violations found` (exit 0)
- `node scripts/harness/line-guard.mjs`:
  `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)`
  `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.` (exit 0)

### 타입 검사 및 범위 밖 무관한 실패 목록:
- `npx tsc --noEmit` 실행 시 당사 작업 파일 7건 타입 에러 0건.
- 본 계약과 무관한 외부 파일 사전 존재 에러:
  - `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx` (TS2552, TS2304)
  - `src/components/production/ecos/__tests__/bom_eco.ui.test.tsx` (TS2353)
- UI 테스트 전체 중 본 계약과 무관한 외부 실패 파일 (QmsInspectionEntryModal 관련, owns 밖):
  - `src/components/qms/__tests__/qms_inspection_entry.ui.test.tsx`
  - `src/app/[lang]/production/qc/__tests__/qmsThirdTabs.ui.test.tsx`
