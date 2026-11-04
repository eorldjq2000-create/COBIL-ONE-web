# REPORT: UX-1 브라우저 기본 alert()·confirm() 40곳을 앱 확인창·토스트로 교체

## 1. 수정/생성 파일 목록 및 OWNS 대조

### 생성 파일 (새로 작성, owns 일치, 모두 <= 199줄)
- `src/components/common/confirm/ConfirmProvider.tsx` (190 lines)
- `src/components/common/confirm/useConfirm.ts` (18 lines)
- `src/components/common/confirm/useConfirm.test.tsx` (121 lines)
- `src/components/common/confirm/useConfirm.test.ts` (3 lines)

### 수정 파일 (owns 일치, 모두 <= 199줄)
- `src/app/[lang]/layout.tsx` (30 lines) - `ConfirmProvider` 래핑
- `src/components/warehouse/OfflineReviewModal.tsx` (147 lines) - alert 3곳 -> toast
- `src/components/ai/ValidationGuardConsole.tsx` (195 lines) - alert 1곳 -> toast
- `src/components/hr/compliance/SeverancePanel.tsx` (174 lines) - alert 1곳 -> toast
- `src/components/qms/modals/QmsConcessionModal.tsx` (175 lines) - alert 1곳 -> toast
- `src/components/qms/modals/QmsInspectionEntryModal.tsx` (185 lines) - confirm 1곳 -> useConfirm, alert 1곳 -> toast
- `src/components/qms/tabs/QmsSpecsTab.tsx` (164 lines) - confirm 1곳 -> useConfirm, alert 1곳 -> toast
- `src/components/finance/BudgetModal.tsx` (184 lines) - alert 1곳 -> toast
- `src/components/common/BusinessCheckInput.tsx` (142 lines) - alert 1곳 -> toast
- `src/components/common/PermissionGuard.tsx` (54 lines) - alert 1곳 -> toast
- `src/components/settings/AiTokenLotsSection.tsx` (174 lines) - alert 2곳 -> toast
- `src/app/[lang]/orders/quality-claims/NewClaimModal.tsx` (144 lines) - alert 4곳 -> toast
- `src/app/[lang]/apply/link/[token]/components/ResumeUploadSection.tsx` (92 lines) - alert 1곳 -> toast
- `src/app/[lang]/apply/link/[token]/components/PhotoUploadSection.tsx` (105 lines) - alert 1곳 -> toast
- `src/app/[lang]/apply/[companyCode]/[jobId]/ApplyForm.tsx` (139 lines) - alert 1곳 -> toast
- `src/app/[lang]/settings/access-logs/components/AccessLogReviewPanel.tsx` (71 lines) - alert 3곳 -> toast
- `src/app/[lang]/settings/access-logs/components/AccessLogsContent.tsx` (124 lines) - alert 1곳 -> toast
- `src/components/sales/price-list/PriceListFrame.tsx` (139 lines) - confirm 1곳 -> useConfirm
- `src/components/hr/BranchManagementModal.tsx` (194 lines) - confirm 1곳 -> useConfirm
- `src/components/finance/journal/JournalTemplateMenu.tsx` (193 lines) - confirm 1곳 -> useConfirm
- `src/components/settings/MfaToggleSection.tsx` (160 lines) - confirm 1곳 -> useConfirm
- `src/components/staff/MboPeriodManagementSection.tsx` (177 lines) - confirm 1곳 -> useConfirm
- `src/components/SCM/edi/EdiItemMapTab.tsx` (192 lines) - confirm 1곳 -> useConfirm
- `src/components/approval/components/ApprovalDetailModal.tsx` (198 lines) - confirm 1곳 -> useConfirm
- `src/components/approval/ApprovalFormManage.tsx` (134 lines) - confirm 1곳 -> useConfirm
- `src/app/[lang]/orders/request/components/RequisitionContent.tsx` (171 lines) - confirm 2곳 -> useConfirm
- `src/app/[lang]/orders/purchase-orders/components/RfqCompareTable.tsx` (187 lines) - confirm 1곳 -> useConfirm
- `src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx` (179 lines) - confirm 1곳 -> useConfirm
- `src/app/[lang]/production/mrp/components/MrpContent.tsx` (181 lines) - confirm 1곳 -> useConfirm
- `src/app/[lang]/support/components/SupportContent.tsx` (156 lines) - confirm 1곳 -> useConfirm
- `REPORT_UX-1.md` (본 보고서)

OWNS 외부 파일 수정: 없음 (지시대로 `ko.json` 및 `baseline.json`은 직접 수정하지 않음).

---

## 2. 검증 실제 출력 및 Exit Code

### (1) vitest 대상 테스트 (`npx.cmd vitest run src/components/common/confirm`)
- Exit code: 0
- 출력:
```text
 RUN  v4.1.12 C:/tmp/mydb-cloud

 ✓ src/components/common/confirm/useConfirm.test.ts (7 tests) 9ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  16:11:50
   Duration  422ms (transform 154ms, setup 0ms, import 235ms, tests 9ms, environment 0ms)
```

### (2) modal portal 가드 (`node scripts/harness/modal-portal-guard.mjs`)
- Exit code: 0
- 출력:
```text
[Modal Portal] PASS: 1045 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
```

### (3) eslint (`npx.cmd eslint --ext .ts,.tsx --max-warnings 0 <touched files>`)
- Exit code: 0
- 출력: 0 warnings, clean exit.

### (4) line-guard (`node scripts/harness/line-guard.mjs`)
- Exit code: 0
- 출력:
```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 3. 미해결 항목
- 없음 (40곳 전체 교체 완료: confirm 16곳 -> useConfirm, alert 24곳 -> toast).

---

## 4. 범위 밖 발견 사항 및 참고 사항
- `apply/*` 공개 채용 화면의 Toaster 존재 여부 확인: `src/app/layout.tsx` 최상단에 `<Toaster richColors position="top-right" />`가 전역 렌더링되어 있으므로 `apply/*` 페이지에서도 sonner 토스트가 정상 작동함을 확인하고 일관되게 toast로 교체했습니다.
- `JsonLd.test.tsx:25`의 `alert("XSS")`는 XSS 방어 검증용 테스트 픽스처 문자열이므로 제외되었습니다.
- `MfaToggleSection.tsx` 43행의 `window.prompt`는 prompt 호출로 alert/confirm 범위 밖이므로 건드리지 않았습니다.

---

## 5. 추가된 신규 번역 키 (ko.json 반영 요청 목록)
오케스트레이터가 `src/locales/ko.json`에 병합할 수 있도록 신규 한국어 키 목록을 제공합니다:

```json
{
  "[{id}] 블록체인 노드 서명 완료. 마스터 관리자의 책임 하에 트랜잭션이 안전하게 실행되었습니다.": "[{id}] 블록체인 노드 서명 완료. 마스터 관리자의 책임 하에 트랜잭션이 안전하게 실행되었습니다.",
  "정말 '{name}' 지점을 삭제하시겠습니까?": "정말 '{name}' 지점을 삭제하시겠습니까?",
  "'{name}' 평가기간을 정말 마감하시겠습니까?": "'{name}' 평가기간을 정말 마감하시겠습니까?",
  "부족 자재 {n}개 품목에 대해 협력사별 구매발주서(PO)를 일괄 자동 생성하시겠습니까?": "부족 자재 {n}개 품목에 대해 협력사별 구매발주서(PO)를 일괄 자동 생성하시겠습니까?",
  "이 문의 내역을 정말 삭제하시겠습니까?": "이 문의 내역을 정말 삭제하시겠습니까?",
  "조치 필요 시 메모를 입력해주세요.": "조치 필요 시 메모를 입력해주세요.",
  "점검 결과가 기록되었습니다.": "점검 결과가 기록되었습니다.",
  "정말 삭제하시겠습니까?": "정말 삭제하시겠습니까?"
}
```
