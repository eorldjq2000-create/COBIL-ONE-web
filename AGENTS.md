<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

코빌원 공통 규칙은 이 폴더 `.agents/rules/common-*.md` 복사본으로 적용된다(원본 `../.agents/rules/`). 동일성을 자동으로 검사하는 스크립트는 아직 없으므로 원본을 고치면 복사본도 같이 고친다. 아래는 MY-DB 프로젝트 특화 지침입니다.

## 1. 완료 선언 전 19개 게이트 기계적 검증
- 작업 완료 선언 전 반드시 `npm run harness`를 실행하여 19개 게이트의 **exit 0 (전체 통과)**를 직접 확인해야 합니다. 목록의 원본은 `scripts/harness.mjs` 의 `gates` 배열이다.
  - 품질: lint, typecheck, typecheck:strict, i18n, line-guard(200줄 래칫), coverage, build
  - 보안: audit, secret, error-leak
  - 정합: api-smoke, rules-parity, indexes-parity, usage-limits-parity, portal-auth-points, kst-guard, view-inline, modal-portal, route-params-guard
- 19개 게이트를 통과하지 않은 상태에서 "완료했다"고 보고하지 마세요.
- 메모리: 19개가 병렬로 돌아 tsc·build 가 기본 힙(약 2GB)에서 `heap out of memory` 로 죽을 수 있다. 그때는 `NODE_OPTIONS=--max-old-space-size=8192 npm run harness` 로 다시 돌린다(코드 실패가 아니다).
- 래칫 기준선(`scripts/harness/baseline.json`)은 낮추기만 한다. 줄 수 검사는 파일 끝 줄바꿈까지 세므로 `wc -l` 기준 199줄 이하로 맞춘다.

## 0. 개인정보·비밀값의 의도치 않은 송신 금지 (보안의 기본, 2026-11-08 사장님 지시)
모든 에이전트(클로드·안티·코덱스)가 코드를 쓸 때 매번 지킨다. 상세는 `.agents/rules/common-security.md` §12.
- 비밀값(서비스 키·개인키·토큰·비밀번호)은 **서버 환경변수로만**. 화면 코드(`'use client'`·components·hooks·contexts)는 `NEXT_PUBLIC_` 허용 목록만 읽는다. 이름에 SECRET·PRIVATE·SERVICE_ROLE·PASSWORD·TOKEN 이 든 `NEXT_PUBLIC_` 금지. 코드·커밋·로그·REPORT 에 키 값을 쓰지 않는다.
- 외부로 나가는 호출(AI·택배·메일·결제·세금계산서·오류 보고)은 **서버 공용 송신 함수 하나**로만: 허용 호스트 목록, 보내기 전 개인정보(주민번호·계좌·카드·전화·이메일·주소) 마스킹 또는 필요한 항목만, 보낸 내역 감사 기록. 개별 `fetch` 금지.
- 오류 보고(Sentry 등)는 `sendDefaultPii=false` + 보내기 전 요청 본문·쿠키·Authorization·개인정보 제거. 로그·감사 로그에는 암호문·해시·토큰·개인정보 **값** 금지(키 이름만).
- 응답은 허용 열만 — `select *` 를 그대로 화면에 내보내지 않는다(RLS 는 행 보호이지 열 보호가 아니다).
- 외부 AI 로 서류를 보낼 때는 화면에 처리 업체 고지가 있어야 하고, 주민번호·계좌는 보내기 전에 가린다.

## 2. API 및 비즈니스 트랜잭션 전담
- **2026-11-06 재구성(ADR `A:/안티그래비티/코빌원/_next/design/pg-rebuild/00_ADR.md`) 이후 원장은 Supabase Postgres 단독이다. Firestore·`firebase-admin` 으로 새 쓰기를 만들지 마라.**
- 재고 수불, 회계 전표, 결제 처리 등 상태 변동은 `/api/v2/*` 라우트(`src/server/http/defineRoute.ts` 공통 래퍼: 인증 → `app.begin_request` → 권한 → DML + 감사 트리거 → 신호)와 Postgres 트랜잭션으로 처리한다. 쓰기는 `Idempotency-Key` 필수.
- 프론트엔드는 Zod 유효성 검증 후 v2 클라이언트(`src/lib/v2`, `src/hooks/v2`) 호출 및 UI 상태 반영만 담당한다.

## 3. 브랜치 및 배포 규격
- 프로덕션 배포 트리거: `git push origin main`
- 작업 전/후 변경사항 커밋 검증을 거친 후 푸시합니다.
- 운영 도메인은 Vercel 에서 고정돼 있을 수 있다. 푸시·Ready 는 배포 증거가 아니다. 기능 표식으로 확인한다.

---

## 규칙 모듈 (Claude Code용 자동 로드)

아래는 Antigravity가 트리거 기반으로 선택 로드하는 규칙들이며,
Claude Code는 `.agents/rules/`를 직접 읽지 못하므로 여기서 import 한다.

### 워크스페이스 공통 규칙 (저장소 안 복사본 — 클라우드 세션에도 실린다)
@.agents/rules/common-core.md
@.agents/rules/common-quality.md
@.agents/rules/common-payments.md
@.agents/rules/common-firestore.md
@.agents/rules/common-harness.md
@.agents/rules/common-gateguard.md
@.agents/rules/common-security.md
@.agents/rules/handoff.md

### MY-DB 전용 규칙
@.agents/rules/integrity.md
@.agents/rules/ui.md
@.agents/rules/knowledge.md
@.agents/rules/feature-flag.md
@.agents/AGENTS.md

## 기능 삭제·무력화로 시험 통과 금지 (사장님 2026-11-09)
"환불을 만드는데 귀찮다고 지우고 테스트 통과됐다 — 이런 거 하면 안 된다."
- 금지: 기능 코드·분기·라우트·필드 삭제, 항상 503/throw 로 바꾸기, 시험이 그 경로를 안 타게 바꾸기, 단언 삭제·완화(toBe→toBeDefined, 기대값 변경, skip)로 통과시키기.
- 연결할 상대 기능이 정말 없을 때만 503 `*_REQUIRED` 로 막을 수 있다. 이때도 기존에 되던 동작은 막지 않고(회귀 금지), 보고서에 "남은 막음" 표(파일:줄, 기다리는 기능)를 적는다.
- 못 고치면 고친 척하지 말고 파일:줄과 이유를 보고하고 멈춘다. 검수자는 삭제 파일·새 503 줄·지워진 단언 수를 먼저 본다.
