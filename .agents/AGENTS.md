<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# MY-DB Agent Rules

코빌원 공통 규칙은 이 폴더의 `common-*.md` 복사본으로 상시 적용된다(원본 `../../.agents/rules/`). MY-DB 전용 규칙은 같은 폴더 `rules/`의 `integrity.md`(always_on), `ui.md`(always_on), `knowledge.md`(always_on), `feature-flag.md`(always_on)다.

## 프로젝트 구조
- **고객용 앱 (현재 작업 공간)**: `MY-DB`
- **관리자용 앱**: `COBIL-admin` (두 앱은 Firestore `my-db-e82f3`를 공유한다 — 컬렉션 스키마를 한쪽만 보고 고치지 않는다)

---
*연관 허브: [[ERP_로드맵]]*
