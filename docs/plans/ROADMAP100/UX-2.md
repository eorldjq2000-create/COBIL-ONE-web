---
intent: UX-2 — ₩ 표기 18곳·하드코딩 /ko 경로·라우터 우회 이동·이미지 alt 누락 정리
risk: low
owns:
  - "src/components/sales/frames/crm/CrmLeadsTab.tsx"
  - "src/components/sales/frames/crm/CrmOpportunitiesTab.tsx"
  - "src/components/sales/frames/SalesShipmentFrame.tsx"
  - "src/components/finance/AnalyticsChartContent.tsx"
  - "src/app/[lang]/orders/shipments/new/components/ShipmentsNewContent.tsx"
  - "src/app/[lang]/(dashboard)/analytics/**"
  - "src/app/[lang]/mobile/dashboard/components/**"
  - "src/lib/bank/bankRowNormalize.ts"
  - "src/lib/trade/tradeAmounts.ts"
  - "src/lib/trade/compareWithLc.ts"
  - "src/app/api/finance/journal/ocr/ocrConfig.ts"
  - "src/components/layout/BlockedScreen.tsx"
  - "src/components/production/RoutingBypassModal.tsx"
  - "src/app/[lang]/dashboard/components/DashboardContent.tsx"
  - "src/components/finance/journal/JournalEntryImageModal.tsx"
  - "src/components/finance/tax/TaxOcrPreviewPane.tsx"
  - "src/components/trade/ReviewSplit.tsx"
  - "src/components/workflow/WorkflowApprovalStampBox.tsx"
  - "src/components/dashboard/Mascot3D.tsx"
  - "src/components/documents/DocumentCompanyHeader.tsx"
  - "src/components/documents/CompanySealBox.tsx"
  - "src/components/approval/components/ApprovalStampSignSelector.tsx"
  - "src/app/api/hr/staff-invites/[id]/reissue/route.ts"
  - "src/app/api/hr/staff-invites/import/route.ts"
  - "src/locales/ko.json"
  - "src/locales/en.json"
  - "src/locales/ja.json"
  - "src/locales/zh.json"
  - "scripts/harness/baseline.json"
  - REPORT_UX-2.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/components src/app/[lang] src/lib/bank src/lib/trade src/app/api/hr/staff-invites src/app/api/finance/journal && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npx vitest run src/lib/bank src/lib/trade src/app/api/hr/staff-invites src/app/api/finance/journal src/components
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

# UX-2 — ₩ 표기 18곳·하드코딩 /ko 경로·라우터 우회 이동·이미지 alt 누락 정리

## 할 일
1. **₩ 18곳** (`grep -rn '₩' src --include=*.ts --include=*.tsx | grep -v test`): 규칙상 통화는 항상 숫자 뒤 `원`. 화면 문자열은 `{n.toLocaleString()}{t('원')}`.
   - `src/lib/bank/bankRowNormalize.ts:99`, `src/app/api/finance/journal/ocr/ocrConfig.ts:38` 는 **입력 파싱용**(엑셀·OCR 원문에서 ₩ 를 지우는 정규식)일 가능성이 높다 — 그렇다면 그대로 두고 REPORT 에 "파싱용이라 유지" 로 적는다.
   - `src/lib/trade/*` 는 외화 표기와 섞여 있을 수 있다 — KRW 일 때만 `원`, 그 밖 통화는 통화코드 그대로.
   - 바뀐 함수의 기존 시험이 ₩ 를 기대하면 기대값을 `원` 으로 고친다(시험 수 유지).
2. **라우터 우회 이동 3곳** (`window.location.href =`): 같은 앱 안 경로면 `useLocalizedRouter().push`, 전체 새로고침이 꼭 필요한 경우(로그아웃·차단 화면)는 그대로 두고 이유를 주석 한 줄.
3. **이미지 alt 누락 9곳**: 의미 있는 이미지는 `alt={t('…')}`, 장식이면 `alt=""`. 도장·서명 이미지는 `alt={t('회사 직인')}` 처럼.
4. **직원 초대 메일의 `/ko/` 고정 2곳**(`src/app/api/hr/staff-invites/**`): 초대 대상의 언어를 알 수 있으면 그 언어, 없으면 회사 기본 언어, 둘 다 없으면 `ko`. 회사 문서에 언어 필드가 있는지 grep 으로 확인 — 없으면 바꾸지 말고 REPORT.
   - `src/app/sitemap.ts`, `src/lib/portal/portalRouteGuard.logic.ts` 의 `/ko` 는 의도된 기본값 — 건드리지 않는다.

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `fix(ui): UX-2 ₩→원 표기, 라우터 우회 이동, 이미지 alt 누락, 초대 메일 언어 경로 정리`
