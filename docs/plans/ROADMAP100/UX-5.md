---
intent: UX-5 — 오류·로딩 화면이 없는 구역에 error.tsx·loading.tsx 추가
risk: low
owns:
  - "src/app/[lang]/meetings/error.tsx"
  - "src/app/[lang]/collaboration/error.tsx"
  - "src/app/[lang]/board/error.tsx"
  - "src/app/[lang]/analytics/error.tsx"
  - "src/app/[lang]/ai-governance/error.tsx"
  - "src/app/[lang]/mobile/error.tsx"
  - "src/app/[lang]/staff/error.tsx"
  - "src/app/[lang]/support/error.tsx"
  - "src/app/[lang]/billing/error.tsx"
  - "src/app/[lang]/meetings/loading.tsx"
  - "src/app/[lang]/collaboration/loading.tsx"
  - "src/app/[lang]/board/loading.tsx"
  - "src/app/[lang]/analytics/loading.tsx"
  - "src/app/[lang]/ai-governance/loading.tsx"
  - "src/app/[lang]/mobile/loading.tsx"
  - "src/app/[lang]/staff/loading.tsx"
  - "src/app/[lang]/support/loading.tsx"
  - "src/app/[lang]/billing/loading.tsx"
  - "src/locales/ko.json"
  - "src/locales/en.json"
  - "src/locales/ja.json"
  - "src/locales/zh.json"
  - "scripts/harness/baseline.json"
  - REPORT_UX-5.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/app/[lang] && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npx vitest run src/app/[lang]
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

# UX-5 — 오류·로딩 화면이 없는 구역에 error.tsx·loading.tsx 추가

## 왜
`approval·dashboard·finance·hr·orders·production·sales·scm·settings·warehouse` 는 구역별 `error.tsx`·`loading.tsx` 가 있어 오류 시 그 구역만 오류 화면이 뜬다. 아래 구역엔 없어 오류가 나면 앱 전체 오류 화면으로 튄다.
대상: meetings, collaboration, board, analytics, ai-governance, mobile, staff, support (billing 은 error 만 있음 → loading 만).

## 할 일
- 기존 `src/app/[lang]/finance/error.tsx`·`loading.tsx` 를 그대로 본떠 만든다(같은 컴포넌트를 재사용하고 있으면 그걸 import). 새 문구가 필요하면 `t()` + 4개 언어 키.
- `error.tsx` 는 `'use client'`, props `{ error, reset }`, Sentry 보고 방식도 finance 와 같게.
- 이미 있는 파일은 만들지 않는다(착수 전 `ls` 로 확인).

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `feat(ui): UX-5 오류·로딩 화면이 없던 8개 구역에 error.tsx·loading.tsx`
