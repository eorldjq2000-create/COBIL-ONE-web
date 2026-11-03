---
intent: UX-4 — 다크모드에서 흰 박스가 그대로 남는 화면 정리
risk: low
owns:
  - "src/components/ui/glass-switch.tsx"
  - "src/components/finance/journal/JournalEntryImageModal.tsx"
  - "src/components/common/PermissionGuard.tsx"
  - "src/components/PayStubViewer.tsx"
  - "src/components/PwaInstallPrompt.tsx"
  - "src/components/trade/**"
  - "src/components/mobile/**"
  - "src/app/[lang]/orders/trade-docs/[id]/page.tsx"
  - "src/app/[lang]/finance/components/NetIncomeCard.tsx"
  - "src/app/[lang]/landing/LandingCtaAndFooter.tsx"
  - "src/app/[lang]/landing/LandingDetailModals.tsx"
  - "src/app/[lang]/settings/audit-logs/components/AuditLogsContent.tsx"
  - "src/app/[lang]/production/qc/components/QcCoaModal.tsx"
  - "src/app/[lang]/mobile/dashboard/components/MobileAiBriefingBanner.tsx"
  - REPORT_UX-4.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/components src/app/[lang] && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npx vitest run src/components
attempt: 1
prior_failure:
  - "t 는 렌더마다 새 함수 — useEffect/useCallback 의존성에 넣지 마라(무한 재조회). 필요하면 useRef"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하"
  - "새 t('한글') 키는 ko.json 에만 넣는다(en·ja·zh 번역은 맨 마지막 I18N-FINAL 에서 한 번에 — 사장님 지시 2026-11-03). t(`템플릿`) 금지 → t('…{n}…').replace('{n}', v)"
  - "i18n 검사기는 .tsx 의 정규식 >\\s*[^<{]*[가-힣] 를 하드코딩으로 센다 — 새 .tsx 에서 '=> void;' 바로 뒤에 한글 주석 금지(interface 위로)"
  - "companyCode·userId·createdAt·updatedAt 식별자는 린트 경고(경고 0 규칙)"
open:
  - none
---

# UX-4 — 다크모드에서 흰 박스가 그대로 남는 화면 정리

## 대상 찾기
`for x in $(grep -rl 'bg-white' src --include=*.tsx | grep -v test); do grep -q 'dark:' $x || echo $x; done` (클로드 실행 시 25개)

## 할 일
- 화면용 컴포넌트에 같은 파일의 이웃 화면과 같은 다크 짝을 붙인다: `bg-white`→`dark:bg-neutral-900`, `border-gray-200`→`dark:border-neutral-800`, `text-gray-900`→`dark:text-white`, `text-gray-500`→`dark:text-neutral-400` (이웃 파일이 slate/zinc 를 쓰면 그 계열을 따른다).
- **제외(종이 출력물이라 흰색이 맞음):** `SalesContractPrint.tsx`, `QuotationTemplate.tsx`, `QuotationPrintModal.tsx`, `DeliveryNoteModal.tsx`, 그리고 `print:` 클래스가 붙은 A4 본문. 이런 파일은 owns 에 없다 — 건드리지 마라.
- 클래스 추가 외 동작 변경 금지. REPORT 에 파일별 전후 클래스 요약.

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `fix(ui): UX-4 다크모드 누락 화면에 dark: 짝 클래스 추가(인쇄물 제외)`
