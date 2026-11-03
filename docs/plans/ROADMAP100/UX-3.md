---
intent: UX-3 — 모바일에서 표가 화면 밖으로 넘치는 41개 파일에 가로 스크롤
risk: low
owns:
  - "src/components/**"
  - "src/app/[lang]/**"
  - REPORT_UX-3.md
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

# UX-3 — 모바일에서 표가 화면 밖으로 넘치는 41개 파일에 가로 스크롤

## 대상 찾기
`for x in $(grep -rl "<table" src --include=*.tsx | grep -v test); do grep -q "overflow-x-auto\|overflow-auto" $x || echo $x; done`
(클로드 실행 시 41개.) **부모 컴포넌트가 이미 `overflow-x-auto` 로 감싸고 있으면 제외** — 각 파일의 사용처를 grep 으로 찾아 확인한다.

## 할 일
- 감싸지 않은 `<table>` 을 `<div className="overflow-x-auto">` 로 감싼다. 표 자체엔 `min-w-full` 또는 기존 `min-w-[...]` 유지.
- 인쇄 전용 컴포넌트(`*Print*`, `QuotationTemplate`, 거래명세표 등 A4 용지)는 제외.
- 레이아웃 외 동작 변경 금지. 클래스만 추가.
- REPORT 에 "고친 파일 / 부모가 이미 감싸서 제외 / 인쇄용이라 제외" 3개 목록.
- 이 계약은 owns 가 넓으므로 **`<table` 을 감싸는 div 추가 외 어떤 수정도 하지 마라.**

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `fix(ui): UX-3 모바일에서 표가 넘치던 화면에 가로 스크롤 감싸기(레이아웃만)`
