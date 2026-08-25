<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# MY-DB Agent Rules

상위 워크스페이스 모듈형 규칙(`.agents/rules/`: `core.md`, `quality.md`, `payments.md`, `firestore.md`, `harness.md`, `handoff.md`)이 상시 적용되며, 아래는 MY-DB 전용 규격입니다.

## 1. 핵심 비즈니스 로직 API 처리 규칙
- 상위 워크스페이스 규칙 `.agents/rules/firestore.md` §1 로 이관됨.
- 재고 수불, 회계 전표, 결제 처리 등 상태 변동은 반드시 Next.js API Routes (`/api/*`) + `firebase-admin` 트랜잭션으로 처리합니다.
- 프론트엔드는 Zod 유효성 검증(`src/validators/*.schema.ts`) 후 fetch 호출 및 UI 상태 반영만 담당합니다.

## 2. KST 기준 시간 처리
- 상위 워크스페이스 규칙 `.agents/rules/core.md` §5 로 이관됨.
- 기준 시간은 무조건 KST (UTC+9)로 처리하며 `YYYY-MM-DD` 추출 또는 KST 오프셋을 저장합니다.

## 3. Vercel 배포 & Git 규격
- 상위 워크스페이스 규칙 `.agents/rules/harness.md` §2 로 이관됨.
- 프로덕션 배포: `git push origin master:main`
- Git/Vercel 계정: `eorldjq2000@gmail.com`

## 4. 문제 해결 철학 및 승인/검증 원칙
- 상위 워크스페이스 규칙 `.agents/rules/core.md` §1~2 및 `handoff.md` 로 이관됨.
- 사전의견조율(승인), 이중검증, 외과적 우회(Surgical Bypass) 준수.

## 5. 클린 코드 & 품질 아키텍처 (Clean Code Principles)
- 상위 워크스페이스 규칙 `.agents/rules/quality.md` §1 로 이관됨.
- Consistent(200줄 세분화), Intentional, Adaptable, Responsible 4원칙 준수.

## 6. 프로젝트 구조 (Project Architecture)
- **고객용 앱 (현재 작업 공간)**: `MY-DB`
- **관리자용 앱 (어드민)**: `COBIL-admin-main`

---
*연관 허브: [[ERP_로드맵]]*

## 7. 세컨드브레인(옵시디언) 동기화 & 기억 추출
- 상위 워크스페이스 규칙 `.agents/rules/harness.md` §1 및 `core.md` 로 이관됨.
- `.agents/rules/knowledge.md` 로 이동 (trigger: model_decision).

## 8. Zero-Trust 팩트체크 & 도구 증거 강제
- 상위 워크스페이스 규칙 `.agents/rules/core.md` §2 로 이관됨.
- `.agents/rules/integrity.md` 로 이동 (trigger: always_on).

## 9. MY-DB 전용 UX / UI 및 모듈 규격
- `.agents/rules/ui.md` 로 이동 (glob: src/components/**, src/app/**).
- `.agents/rules/feature-flag.md` 로 이동 (trigger: model_decision).
- `.agents/rules/integrity.md` 로 이동 (trigger: always_on).
