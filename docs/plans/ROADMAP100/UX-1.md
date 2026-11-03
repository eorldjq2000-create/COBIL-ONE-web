---
intent: UX-1 — 브라우저 기본 alert()·confirm() 40곳을 앱 확인창·토스트로 교체
risk: low
owns:
  - "src/components/common/confirm/**"
  - "src/components/warehouse/OfflineReviewModal.tsx"
  - "src/components/ai/ValidationGuardConsole.tsx"
  - "src/components/hr/compliance/SeverancePanel.tsx"
  - "src/components/qms/modals/QmsConcessionModal.tsx"
  - "src/components/qms/modals/QmsInspectionEntryModal.tsx"
  - "src/components/qms/tabs/QmsSpecsTab.tsx"
  - "src/components/finance/BudgetModal.tsx"
  - "src/components/common/BusinessCheckInput.tsx"
  - "src/components/common/PermissionGuard.tsx"
  - "src/components/settings/AiTokenLotsSection.tsx"
  - "src/app/[lang]/orders/quality-claims/NewClaimModal.tsx"
  - "src/app/[lang]/apply/link/[token]/components/ResumeUploadSection.tsx"
  - "src/app/[lang]/apply/link/[token]/components/PhotoUploadSection.tsx"
  - "src/app/[lang]/apply/[companyCode]/[jobId]/ApplyForm.tsx"
  - "src/app/[lang]/settings/access-logs/components/AccessLogReviewPanel.tsx"
  - "src/app/[lang]/settings/access-logs/components/AccessLogsContent.tsx"
  - "src/components/sales/price-list/PriceListFrame.tsx"
  - "src/components/hr/BranchManagementModal.tsx"
  - "src/components/finance/journal/JournalTemplateMenu.tsx"
  - "src/components/settings/MfaToggleSection.tsx"
  - "src/components/staff/MboPeriodManagementSection.tsx"
  - "src/components/SCM/edi/EdiItemMapTab.tsx"
  - "src/components/approval/components/ApprovalDetailModal.tsx"
  - "src/components/approval/ApprovalFormManage.tsx"
  - "src/app/[lang]/orders/request/components/RequisitionContent.tsx"
  - "src/app/[lang]/orders/purchase-orders/components/RfqCompareTable.tsx"
  - "src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx"
  - "src/app/[lang]/production/mrp/components/MrpContent.tsx"
  - "src/app/[lang]/support/components/SupportContent.tsx"
  - "src/components/Providers.tsx"
  - "src/app/[lang]/layout.tsx"
  - "src/locales/ko.json"
  - "src/locales/en.json"
  - "src/locales/ja.json"
  - "src/locales/zh.json"
  - "scripts/harness/baseline.json"
  - REPORT_UX-1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/components src/app/[lang] && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npx vitest run src/components/common src/components/qms src/components/approval src/app/[lang]
attempt: 1
prior_failure:
  - "t 는 렌더마다 새 함수 — useEffect/useCallback 의존성에 넣지 마라(무한 재조회). 필요하면 useRef"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하"
  - "새 t('한글') 키는 ko·en·ja·zh 4개 json 모두에 넣는다. t(`템플릿`) 금지 → t('…{n}…').replace('{n}', v)"
  - "i18n 검사기는 .tsx 의 정규식 >\\s*[^<{]*[가-힣] 를 하드코딩으로 센다 — 새 .tsx 에서 '=> void;' 바로 뒤에 한글 주석 금지(interface 위로)"
  - "companyCode·userId·createdAt·updatedAt 식별자는 린트 경고(경고 0 규칙)"
open:
  - none
---

# UX-1 — 브라우저 기본 alert()·confirm() 40곳을 앱 확인창·토스트로 교체

## 왜
브라우저 기본 `alert()`(24곳)·`confirm()`(16곳)은 다크모드·모바일·다국어를 무시하고, 확인 버튼 문구도 브라우저 언어로 나온다. 앱의 나머지는 `sonner` 토스트와 `ModalPortal` 모달을 쓴다.

## 할 일
1. `src/components/common/confirm/` 에 공용 확인창을 만든다.
   - `ConfirmProvider.tsx` — 앱 최상단에 한 번 감싼다(`src/components/Providers.tsx` 또는 `src/app/[lang]/layout.tsx` 중 Provider 가 모여 있는 곳. 먼저 grep 으로 확인). 내부 모달은 `ModalPortal` + 기존 `src/components/ui/dialog.tsx` 스타일.
   - `useConfirm.ts` — `const confirm = useConfirm(); if (!(await confirm({ title, message, confirmText?, danger? }))) return;` 형태로 Promise<boolean> 반환.
   - 버튼 문구·제목은 `t()`(기본값 `t('확인')`, `t('취소')`). 키보드: Enter=확인, Esc=취소. 포커스는 확인 버튼에.
   - 시험: `confirm/useConfirm.test.tsx` — 확인 true, 취소 false, Esc false, 두 번 연속 호출 시 순서대로.
2. `confirm(` 16곳 → `await confirm({...})`. 원래 문구를 `message` 로 그대로 옮기고 `t()` 로 감싼다(동적 값은 `{n}` 치환).
   - 이벤트 핸들러가 동기 함수면 `async` 로 바꾼다. 그 함수의 호출부가 반환값을 쓰는지 확인.
3. `alert(` 24곳 → 성공은 `toast.success`, 실패/검증 오류는 `toast.error`, 안내는 `toast.info`(`sonner`). 문구는 `t()`.
   - `apply/*` (채용 지원자용 공개 화면)도 동일. 단 Toaster 가 그 레이아웃에 있는지 먼저 확인하고, 없으면 REPORT 에 적고 그 파일은 건너뛴다.
4. 끝나면 `grep -rnE '\balert\(|[^.a-zA-Z]confirm\(' src --include=*.tsx | grep -v test` 가 0건이어야 한다(테스트 파일 제외).

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `refactor(ui): UX-1 브라우저 기본 alert·confirm 40곳을 앱 확인창(useConfirm)·토스트로 교체 — 다크모드·다국어·모바일 일관`
