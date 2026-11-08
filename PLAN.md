---
intent: PGR12-DIET — Cloudflare Workers 배포를 가능하게 서버 번들을 64MiB 아래로 줄이고(현재 79.28MiB, CFSPIKE 실측), 빌드가 Firebase 비밀키 없이도 되게 한다(옛 firebase-admin 이 import 시점에 FIREBASE_PRIVATE_KEY 를 요구해 빌드 중단).
risk: high
bundle: 같은 목표(빌드·배포 가능화)의 빌드 보정과 번들 감량을 한 계약으로 묶음
owns:
  - src/lib/firebase-admin.ts
  - src/lib/firebase-admin*.test.ts
  - src/lib/webllm.ts
  - src/hooks/useLocalAi.ts
  - src/hooks/useLocalAi*.test.ts
  - src/contexts/LanguageContext.tsx
  - src/lib/i18n/**
  - next.config.ts
  - REPORT_PGR12-DIET.md
owns_source: 클로드 확인(11-08 17:40) — 빌드 실패 원문 A:/lanes/pgr12-gates/REPORT_PGR12-GATES.md 4절(/api/apply·/api/ai/tokens 가 src/lib/firebase-admin.ts:38 에서 throw, 이 파일은 adminApp·adminDb 를 모듈 최상위에서 즉시 초기화, import 하는 파일 482개). 번들 상위 모듈 A:/lanes/pgr12-cfspike/REPORT_PGR12-CFSPIKE.md 표(@mlc-ai/web-llm 5.77MB 는 src/lib/webllm.ts·src/hooks/useLocalAi.ts 에서만 사용, 번역 사전 4개 언어 합 ~10MB 는 src/contexts/LanguageContext.tsx:4 정적 import 와 :63 템플릿 동적 import, src/lib/i18n/getDictionary.ts:4 템플릿 동적 import 로 SSR 청크에 중복 인라인).
verify: npx tsc --noEmit -p . && npx vitest run src/lib src/hooks src/contexts && npx vitest run -c vitest.ui.config.mts && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/client-secret-guard.mjs && test -s REPORT_PGR12-DIET.md
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 빌드·시험은 포그라운드로. 커밋하지 마라(클로드가 검수 후 커밋). BOM 없이.
먼저 읽을 것: C:/Users/cs376/.agents/skills/workers-best-practices/SKILL.md, AGENTS.md §0(비밀값은 서버 환경변수로만). Next.js 는 설치된 버전 문서(node_modules/next/dist/docs/)를 확인하고 쓴다.
**기존 시험 단언 삭제·완화 금지. 번역 키 삭제 금지. 기능 제거 금지(ADR D11)** — 줄이는 것은 "서버 번들에 들어가면 안 되는 것"뿐.

## 할 일 1번 — 기준치 먼저
A:/lanes/pgr12-cfspike/PLAN.md 의 1~3번 절차(WSL ~/dietspike 로 복사 → npm ci → `npx @opennextjs/cloudflare@latest build` → worker.js 압축 전 크기)를 이 폴더 HEAD 로 돌려 **고치기 전 크기**를 REPORT 에 기록(79.28MiB 근처여야 함). WSL 쪽 rm 은 ~/dietspike 한 곳에만.

## 할 일
2. **firebase-admin 지연 초기화** — `adminApp`·`adminDb`·`getAdminDb` 등 export 이름과 사용법은 그대로 두고, 실제로 처음 쓸 때 초기화되게 바꾼다(예: 지연 getter 또는 Proxy). 비밀키가 없을 때 throw 는 **처음 사용 시점**에만. 시험: 비밀키 없는 환경에서 모듈 import 만으로는 throw 하지 않고, 사용하면 같은 오류 문구로 throw.
3. **web-llm 서버 번들 제외** — webllm.ts·useLocalAi.ts 에서 `@mlc-ai/web-llm` 을 화면에서 실제 쓸 때만 동적 import 하고, 서버 번들에 안 들어가게(next.config 의 serverExternalPackages 또는 클라이언트 전용 경계 — 설치 버전 문서 기준으로 선택하고 근거를 REPORT 에).
4. **번역 사전 중복 제거** — 서버 렌더링 청크마다 4개 언어 사전 전체가 인라인되지 않게: 요청 언어 하나만 로드되는 구조(언어별 명시적 import 맵 등). LanguageContext 의 ko 정적 import 가 꼭 필요한지 확인(초기 화면 깜박임 방지라면 유지하되 근거). 화면 동작은 그대로 — UI 시험·check_i18n 통과.
5. 1번과 같은 방법으로 **고친 뒤 크기** 측정. 목표 64MiB(67,108,864 bytes) 미만. 못 미치면 남은 상위 10개 모듈과 다음 감량 후보(옛 Firestore 관리 라이브러리 등)를 표로.
6. pgr-build 폴더(A:/lanes/pgr-build)는 건드리지 말고, 이 레인에서 `npm run build` 가 비밀키 없이 "Collecting page data" 를 통과하는지 확인(정션 탓에 레인에서 빌드가 안 되면 WSL 복사본의 빌드 결과로 갈음하고 REPORT 에 명시).
7. REPORT_PGR12-DIET.md: 전후 크기 표, 바꾼 내용과 근거, 시험 결과 숫자.
