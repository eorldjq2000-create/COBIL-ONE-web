---
intent: PGR12-DIET2 — Workers 번들 감량 2차. 화면 전용 AI 엔진(@mlc-ai/web-llm 5.73MB)이 대시보드·명령창 경로로 서버 렌더링(SSR) 번들에 남아 있다. 이를 화면에서만 로드되게 분리하고, 같은 방식으로 SSR 에 끌려 들어간 화면 전용 대형 라이브러리를 줄인다.
risk: medium
bundle: 같은 원인(화면 전용 코드의 SSR 유입) 감량을 한 계약으로 묶음
owns:
  - src/app/[lang]/dashboard/components/DashboardContent.tsx
  - src/components/CommandPalette.tsx
  - src/components/**/LocalAi*.tsx
  - src/hooks/useLocalAi.ts
  - src/app/[lang]/dashboard/components/**/*.test.tsx
  - src/components/**/CommandPalette*.test.tsx
  - REPORT_PGR12-DIET2.md
owns_source: 클로드 확인(11-08 17:10) — A:/lanes/pgr12-diet/REPORT_PGR12-DIET.md 4절 표 2위(web-llm SSR 잔류 5.73MB, DashboardContent·CommandPalette 가 SSR 그래프에 연결). git grep useLocalAi·webllm 사용 tsx 는 src/app/[lang]/dashboard/components/DashboardContent.tsx, src/components/CommandPalette.tsx 두 개.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && npx vitest run src/hooks src/components && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && test -s REPORT_PGR12-DIET2.md
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 빌드·시험은 포그라운드로. 커밋하지 마라. BOM 없이.
먼저 읽을 것: node_modules/next/dist/docs/ 의 lazy loading·dynamic import(ssr: false) 문서(설치 버전 기준), C:/Users/cs376/.agents/skills/workers-best-practices/SKILL.md, A:/lanes/pgr12-diet/REPORT_PGR12-DIET.md.
**기능 제거 금지(ADR D11)** — 로컬 AI 기능은 그대로 동작해야 한다(브라우저에서 필요할 때 로드). 기존 시험 단언 삭제·완화 금지.

## 할 일
1. **기준치** — A:/lanes/pgr12-diet/REPORT_PGR12-DIET.md 1번과 같은 절차(WSL ~/diet2spike 복사 → npm ci → `npx @opennextjs/cloudflare@latest build`)로 고치기 전 worker.js 압축 전 크기 기록(79.67MiB 근처). WSL rm 은 ~/diet2spike 한 곳에만.
2. 로컬 AI 를 쓰는 부분을 별도 클라이언트 컴포넌트로 떼고 `next/dynamic(..., { ssr: false })` 로 불러, web-llm 이 SSR 그래프에 들어가지 않게 한다. DashboardContent·CommandPalette 의 나머지 동작은 그대로.
3. 같은 측정에서 SSR 청크 상위 20개 중 "화면 전용"(브라우저 API 전용: 캔버스·PDF 렌더·차트·html2canvas 등)인 것을 표로 뽑고, owns 안에서 같은 방식으로 분리 가능한 것만 처리. owns 밖이면 다음 계약 후보로 표에만.
4. 고친 뒤 크기 측정. REPORT_PGR12-DIET2.md: 전후 크기, 분리한 것, 다음 감량 후보 표(파일·크기·방법).
