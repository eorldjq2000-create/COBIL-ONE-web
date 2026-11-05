<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# COBIL-admin 프로젝트 규칙 (Trigger-based Rules Pointer)

- **[작업 전 최우선 RULE / 사전 의견 조율 / 대화 언어]** → `.agents/rules/process.md` (trigger: always_on)
- **[검증 하네스 / 백업 및 버전 확인 / 배포 계정 / 이중 검증 / 자율 버전 관리]** → `.agents/rules/harness.md` (trigger: always_on)
- **[클린 코드 및 품질 아키텍처 원칙]** → `.agents/rules/quality.md` (trigger: always_on)
- **[보안 토큰 취급 / 대화 기록 폴더링 보관]** → `.agents/rules/governance.md` (trigger: always_on)

---
*연관 허브: [[ERP_로드맵]]*

---

## 규칙 모듈 (Claude Code용 자동 로드)

아래는 Antigravity가 트리거 기반으로 선택 로드하는 규칙들이며,
Claude Code는 `.agents/rules/`를 직접 읽지 못하므로 여기서 import 한다.

### 워크스페이스 공통 규칙
@../../.agents/rules/common-core.md
@../../.agents/rules/common-quality.md
@../../.agents/rules/common-payments.md
@../../.agents/rules/common-firestore.md
@../../.agents/rules/common-harness.md
@../../.agents/rules/common-gateguard.md
@../../.agents/rules/handoff.md

### COBIL-admin 전용 규칙
@.agents/rules/process.md
@.agents/rules/quality.md
@.agents/rules/harness.md
@.agents/rules/governance.md

