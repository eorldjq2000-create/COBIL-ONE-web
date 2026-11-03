---
intent: LINT-9 — ESLint 8(지원 종료)→9 flat config + eslint-config-next 16 + react-hooks 규칙
risk: medium
owns:
  - "package.json"
  - "package-lock.json"
  - ".eslintrc.json"
  - "eslint.config.mjs"
  - ".eslintignore"
  - REPORT_LINT-9.md
verify: npm run lint && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p .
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

# LINT-9 — ESLint 8(지원 종료)→9 flat config + eslint-config-next 16 + react-hooks 규칙

## 왜
`eslint@8.57`(지원 종료) + `eslint-config-next@14` 인데 Next 는 16. 지금 `.eslintrc` 는 Next 설정을 확장하지 않아 **react-hooks 규칙이 아예 없다**(예: `react-hooks/exhaustive-deps` 를 쓰면 "규칙 없음" 오류). 훅 의존성 실수(무한 재조회 등)를 아무도 잡지 못하는 상태.

## 할 일 (2단계 — 이 계약은 1단계만)
1. `node_modules/next/dist/docs/` 에서 Next 16 ESLint 안내를 먼저 읽는다(AGENTS.md 지시).
2. `eslint@9`, `eslint-config-next@16`(Next 와 같은 메이저), `@eslint/eslintrc`(FlatCompat 필요 시) 설치. `.eslintrc.json` 의 **기존 규칙(회사코드·user_id 식별자 금지 등 no-restricted-syntax 전부)** 을 `eslint.config.mjs` 로 그대로 옮긴다. `.eslintignore` 내용도 `ignores` 로.
3. `react-hooks/rules-of-hooks: error`, `react-hooks/exhaustive-deps: off` 로 시작(경고 0 규칙 때문에 켜면 즉시 실패). `@next/next/*` 규칙도 우선 `off`.
4. `package.json` 의 `lint` 스크립트를 flat config 에 맞게(`eslint . --max-warnings=0`). lint-staged 의 `npx eslint` 도 동작 확인.
5. `npm run lint` exit 0. rules-of-hooks 위반이 나오면 **고치지 말고** 목록만 REPORT(2단계 계약 LINT-9b 에서 수정).

## 공통 (모든 ROADMAP100 계약)
- 포그라운드만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. owns 밖 수정 금지(필요하면 멈추고 REPORT).
- 래칫(`scripts/harness/baseline.json`, `kst-baseline.json`, `error-leak-baseline.json`)은 **낮추기만**. 끝나면 줄어든 값으로 낮춘다.
- 커밋: `git -c core.hooksPath=/dev/null commit -m "<제목>"`. REPORT_<ID>.md 에 ① 수정 파일과 owns 대조 ② verify 실제 출력 끝 10줄+exit code ③ 못 한 것 ④ 발견했으나 안 고친 것.
- 근거 조사: 클로드가 2026-11-03 정적 스캔으로 만든 목록이다. 착수 전 같은 grep 을 다시 돌려 목록이 맞는지 확인하고, 달라졌으면 **현재 결과 기준**으로 하되 REPORT 에 차이를 적는다.

커밋 제목: `chore(lint): LINT-9 ESLint 9 flat config + eslint-config-next 16 + react-hooks rules-of-hooks(기존 규칙 그대로 이전)`
