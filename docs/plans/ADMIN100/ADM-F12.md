---
intent: ADM-F12 — 데모 회사 원클릭 생성·초기화·만료 정리
risk: medium
owns:
  - "apps/admin/src/app/api/admin/demo-companies/**"
  - "apps/admin/src/components/companies/**"
  - "src/lib/demo/**"
  - "scripts/e2e/seed/**"
  - "src/lib/finance/taxInvoice/providerFactory.server.ts"
  - "src/lib/codef/codefClient.ts"
  - "src/services/scm/edi/outboundSend.ts"
  - "src/app/api/portone/**"
  - "src/app/api/cron/company-purge/**"
  - REPORT_ADM-F12.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness && (cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness)
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/demo-company/
---

# ADM-F12 — 데모 회사 원클릭 생성·초기화·만료 정리

## 할 일 (SPEC §1~§4) — 선행: E2E-0(시드 생성기)
1. 시드는 E2E-0 생성기 재사용(새로 만들지 않음).
2. 외부 공급자 진입점에서 `isDemoMode` 면 목/거부(각 1~3줄), 메일·푸시 차단.
3. 생성·초기화·만료 정리. 삭제 범위가 `DEMO-` 회사 밖으로 못 나가는 단언 시험.

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(admin): ADM-F12 데모 회사 원클릭 생성·초기화·만료 정리(외부 호출 차단, E2E 시드 재사용)`
