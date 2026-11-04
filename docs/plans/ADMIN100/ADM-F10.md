---
intent: ADM-F10 — 백업 결과 이력·분기 복구 연습 기록
risk: low
owns:
  - "src/app/api/cron/firestore-backup/route.ts"
  - "apps/admin/src/app/backups/**"
  - "apps/admin/src/app/api/admin/restore-drills/**"
  - "apps/admin/src/components/backups/**"
  - "apps/admin/src/components/Sidebar.tsx"
  - REPORT_ADM-F10.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness && (cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness)
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/backup-log/
---

# ADM-F10 — 백업 결과 이력·분기 복구 연습 기록

## 할 일 (SPEC §1~§4) — 선행: ADM-F4(withCronRun)
1. 백업 크론이 크기·컬렉션 수를 실행 기록에 남김(동작 변경 없음).
2. 30일 달력, 복구 연습 체크리스트·기록(append-only), 분기 경고.

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(admin): ADM-F10 백업 결과 30일 달력·분기 복구 연습 체크리스트 기록`
