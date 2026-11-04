---
intent: 새로 공개된 PostCSS 취약점(GHSA-rj75-hqrm-r3gf)으로 harness audit 게이트가 실패해 모든 커밋이 막힘 — 기능 변화 없이 의존성만 고쳐 게이트를 다시 통과시킨다
risk: medium
owns:
  - package.json
  - package-lock.json
  - scripts/harness/baseline.json   # audit 숫자 '하향'만 허용
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness
attempt: 1
prior_failure:
  - "(예방) npm audit fix --force 는 @tailwindcss/typography 를 0.5.4 로 '내리는' 깨지는 변경이라 금지"
  - "(예방) 게이트를 통과시키려고 scripts/harness/baseline.json 의 audit 숫자를 올리는 것 금지 — 래칫은 낮추기만"
open:
  - none
---

# AUDIT-PCSS — PostCSS 선택자 파서 취약점으로 막힌 audit 게이트 복구

## 사실 (2026-11-04 클로드 확인, 브랜치 `claude/festive-meitner-sqhqa6` 기준)
- `npm audit --omit=dev` → **moderate 18건**, 원인 1개: `postcss-selector-parser` (GHSA-rj75-hqrm-r3gf, 평탄 선택자 파싱 2차 복잡도 → CPU 고갈).
- 경로(`npm ls postcss-selector-parser`):
  - `@tailwindcss/typography@0.5.20` → `postcss-selector-parser@6.0.10`
  - `tailwindcss@3.4.19` → `postcss-selector-parser@6.1.5`, `postcss-nested@6.2.0` → `6.1.5`
- 게이트: `scripts/harness.mjs` 의 `audit` = `node scripts/harness/audit-guard.mjs`, 기준은 `scripts/harness/baseline.json` 의 `audit` 숫자.
- 실제 위험: 빌드 도구(CSS 처리) 단계라 운영 서버 요청 경로에는 없음 → 급하지 않지만 **게이트가 막혀 다른 모든 계약의 커밋이 막히므로 맨 앞에서 처리**.

## 할 일 (순서대로, 먼저 되는 것에서 멈춘다)
1. `npm view postcss-selector-parser versions --json | tail` 과 권고문(`npm audit --json` 의 `fixAvailable`·`range`)으로 **고쳐진 버전**을 확인한다.
2. 고쳐진 버전이 **6.x 안에** 있으면: `package.json` `overrides` 에 `"postcss-selector-parser": "^<고쳐진 6.x>"` 한 줄 추가 → `npm install` → `npm ls postcss-selector-parser` 가 전부 그 버전인지 확인.
3. 고쳐진 버전이 7.x 에만 있으면: overrides 로 7.x 를 강제하지 **말고** 먼저 `tailwindcss`·`@tailwindcss/typography` 최신 3.x/0.5.x 가 고쳐진 파서를 쓰는지 `npm view` 로 확인 → 쓰면 그 버전으로 올린다(메이저 변경 금지: tailwind 4 로 올리지 않는다).
4. 2·3 모두 안 되면(아직 수정본 없음): 코드는 건드리지 말고 **멈춰서 보고** — 사장님 선택지: ① 수정본 나올 때까지 audit 게이트 기준을 임시로 올리는 것을 사장님이 명시 승인 ② 대기. 스스로 baseline 을 올리지 않는다.

## 확인 (전부 해야 완료)
- `npm audit --omit=dev` 에서 GHSA-rj75-hqrm-r3gf 사라짐.
- `npm run build` 성공 + 화면 스타일 변화 없음: 프로즈(typography) 쓰는 화면 1곳(`grep -rl "prose" src | head -1`)과 랜딩 `/ko` 를 수정 전·후 스크린샷 비교.
- `verify` exit 0. 줄어든 audit 숫자가 있으면 `baseline.json` 을 **낮추는 방향으로** 갱신(올리는 것은 금지).

## 보고
수정한 파일, 고친 버전, `npm ls` 결과, harness 전체 출력과 exit code.
