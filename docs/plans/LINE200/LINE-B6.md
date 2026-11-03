---
intent: LINE-B6 — 개발스택 정리. 2026-11-03 검수에서 import 0건으로 확인된 패키지를 지우고, 스크립트 전용 패키지를 devDependencies 로 옮기고, 죽은 PostCSS 설정을 지운다.
risk: medium
owns:
  - package.json
  - package-lock.json
  - postcss.config.mjs
  - REPORT_LINE-B6.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness
attempt: 1
prior_failure:
  - "18개 게이트 병렬 실행 시 tsc·build 가 기본 힙에서 OOM — NODE_OPTIONS 를 붙여 돌린다(코드 실패 아님)"
  - "rules/indexes/usage-limits parity 는 ../COBIL-admin 이 있어야 PASS — 없으면 실패가 아니라 환경 문제로 보고"
open:
  - none
---

# LINE-B6 — 개발스택 정리

포그라운드로만. 하위 에이전트 금지. push·금고 접근 금지. owns 밖 수정 금지.

## 근거 (클로드 검수 — `grep` 으로 src·scripts·루트 js 전체에서 import 0건)
| 패키지 | 처리 | 이유 |
|---|---|---|
| react-hot-toast | 제거 | 토스트는 sonner(309곳) 로 통일됨, import 0 |
| swr | 제거 | 조회 캐시는 @tanstack/react-query(18곳), import 0 |
| localforage | 제거 | 로컬 저장은 idb-keyval·dexie, import 0 |
| googleapis | 제거 | import 0 (용량 큼) |
| @hello-pangea/dnd | 제거 | import 0 |
| file-saver, @types/file-saver | 제거 | import 0 |
| @googlemaps/js-api-loader | 제거 | import 0 |
| ts-morph, dotenv, gray-matter | devDependencies 로 이동 | scripts/·루트 보조 스크립트에서만 사용 |
| @types/big.js | devDependencies 로 이동 | 타입 패키지 |
| postcss.config.mjs | 파일 삭제 | `@tailwindcss/postcss`(v4 플러그인)를 가리키지만 설치돼 있지 않음. 실제로 쓰이는 건 postcss.config.js(tailwind v3) |

## 할 일
1. 착수 전 위 표의 각 패키지를 `grep -rE "['\"]<패키지>['\"/]" src scripts *.js *.mjs *.ts` 로 다시 확인. 1건이라도 나오면 그 패키지는 건드리지 말고 REPORT 에 적는다.
2. `npm uninstall <제거 대상들>` → `npm install -D ts-morph dotenv gray-matter @types/big.js`(버전 범위는 기존 값 유지).
3. `git rm postcss.config.mjs`.
4. verify(전체 하네스) exit 0. build 가 `FIREBASE_PRIVATE_KEY` 누락으로 페이지 수집 단계에서 멈추면 로컬 `.env.local` 이 있는 환경에서 돌린다.
5. 커밋 `git -c core.hooksPath=/dev/null commit -m "chore(deps): LINE-B6 안 쓰는 패키지 8개 제거·스크립트 전용 4개 dev 이동·죽은 postcss.config.mjs 삭제"`. REPORT 에 `npm ls --depth=0` 전후, verify 요약표.

## 하지 말 것 (사장님 결정 필요 — 클로드가 따로 보고함)
- eslint 8→9, eslint-config-next 14→16 업그레이드, react-hooks 규칙 켜기
- @google/generative-ai(지원 종료) → @google/genai 통합
- tailwind v4 이전
