<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

코빌원 공통 규칙은 이 폴더 `.agents/rules/common-*.md` 복사본으로 적용된다(원본 `../.agents/rules/`, 린트가 동일성 강제). 아래는 MY-DB 프로젝트 특화 지침입니다.

## 1. 완료 선언 전 11개 게이트 기계적 검증
- 작업 완료 선언 전 반드시 `npm run harness`를 실행하여 11개 게이트(lint, typecheck, strict typecheck, i18n, 200줄 래칫, audit 보안 래칫, 커버리지 래칫, build, secret, api-smoke, rules-parity)의 **exit 0 (전체 통과)**를 직접 확인해야 합니다.
- 11개 게이트를 통과하지 않은 상태에서 "완료했다"고 보고하지 마세요.

## 2. API 및 비즈니스 트랜잭션 전담
- 재고 수불, 회계 전표, 결제 처리 등 상태 변동은 반드시 `/api/*` (Next.js Serverless API Route) + `firebase-admin` 트랜잭션으로 처리합니다.
- 프론트엔드는 Zod 유효성 검증 후 fetch 호출 및 UI 상태 반영만 담당합니다.

## 3. 브랜치 및 배포 규격
- 프로덕션 배포 트리거: `git push origin master:main`
- 작업 전/후 변경사항 커밋 검증을 거친 후 푸시합니다.

---

## 규칙 모듈 (Claude Code용 자동 로드)

아래는 Antigravity가 트리거 기반으로 선택 로드하는 규칙들이며,
Claude Code는 `.agents/rules/`를 직접 읽지 못하므로 여기서 import 한다.

### 워크스페이스 공통 규칙
@../.agents/rules/core.md
@../.agents/rules/quality.md
@../.agents/rules/payments.md
@../.agents/rules/firestore.md
@../.agents/rules/harness.md
@../.agents/rules/security.md
@.agents/rules/common-gateguard.md
@.agents/rules/handoff.md

### MY-DB 전용 규칙
@.agents/rules/integrity.md
@.agents/rules/ui.md
@.agents/rules/knowledge.md
@.agents/rules/feature-flag.md
@.agents/AGENTS.md
