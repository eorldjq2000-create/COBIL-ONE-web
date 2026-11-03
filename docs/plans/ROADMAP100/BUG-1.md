---
intent: BUG-1 — 작업자 보고로 모인 작은 버그 4건
risk: low
owns:
  - "src/components/dashboard/InventoryTab.tsx"
  - "src/components/dashboard/custom/CustomWidgetConfigModal.tsx"
  - "src/app/[lang]/mfa-recovery/useMfaRecovery.ts"
  - "src/app/api/qms/inspections/route.ts"
  - "src/services/qms/inspections/**"
  - "src/components/sales/frames/useSalesCrm.ts"
  - "src/components/sales/frames/SalesCrmFrame.tsx"
  - "src/locales/ko.json"
  - "src/locales/en.json"
  - "src/locales/ja.json"
  - "src/locales/zh.json"
  - "scripts/harness/baseline.json"
  - REPORT_BUG-1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/components/dashboard src/app/[lang]/mfa-recovery src/app/api/qms src/services/qms src/components/sales/frames && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npx vitest run src/components/dashboard src/app/api/qms src/services/qms src/components/sales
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

# BUG-1 — 작업자 보고로 모인 작은 버그 4건

1. `InventoryTab.tsx` — props `totalCount`·`itemsPerPage` 를 받고도 무시하고 `totalCount={allItems.length}`·`itemsPerPage={50}` 하드코딩. 호출부가 무엇을 넘기는지 확인해 props 를 쓰게(없으면 기존값 기본값으로).
2. `CustomWidgetConfigModal.tsx` — `config` 상태를 `currentVisibility` 로 **처음 한 번만** 초기화. 모달을 다시 열 때 최신 설정이 반영되게(열릴 때 동기화). 
3. `useMfaRecovery.ts:30` 부근 — 빈 의존성 effect 가 아래에서 정의된 `completeSignIn` 을 호출(지금은 우연히 동작). 함수 정의를 effect 위로 올린다. 동작 변경 없음.
4. `useSalesCrm.ts` — `loading` 상태를 세팅만 하고 화면에 안 씀 → `SalesCrmFrame` 에 기존 로딩 표시 패턴(이웃 프레임 참고)으로 표시.
- (조사만) `qms/inspections` 수정 요청(corrections)이 하위 컬렉션에만 쌓이고 본문 값은 안 바뀐다 — 의도된 감사 이력인지 화면(QmsInspectionsTab)이 보정값을 보여주는지 확인해 REPORT 에 결론만. 수정하지 마라.

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `fix: BUG-1 재고탭 페이지 props 무시·위젯설정 모달 재오픈 동기화·MFA 복구 effect 순서·CRM 로딩 표시`
