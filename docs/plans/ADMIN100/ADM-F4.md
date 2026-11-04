---
intent: ADM-F4 — 크론 실행 기록 헬퍼·모니터 화면
risk: medium
owns:
  - "src/lib/cron/withCronRun.ts"
  - "src/lib/cron/withCronRun.test.ts"
  - "src/app/api/cron/**/route.ts"
  - "apps/admin/src/app/api/cron/**/route.ts"
  - "apps/admin/src/lib/cron/**"
  - "apps/admin/src/app/api/admin/crons/**"
  - "apps/admin/src/app/crons/**"
  - "apps/admin/src/components/crons/**"
  - "apps/admin/src/components/Sidebar.tsx"
  - REPORT_ADM-F4.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness && (cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness)
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/cron-monitor/
---

# ADM-F4 — 크론 실행 기록 헬퍼·모니터 화면

## 할 일
1. `withCronRun(name, handler)`(SPEC §1) + 시험(성공·실패·기록 실패 무영향·연속 실패 3회 알림 1회). MERGE-ADMIN 으로 공통 위치가 생겼으면 거기에, 아니면 고객앱 `src/lib/cron/` 에 두고 관리자는 같은 파일을 복사하지 말고 open.
2. 고객앱 크론 라우트 23개 + `minutely-dispatcher` 하위 호출 + 관리자 크론을 감싼다(동작 변경 없음). 정적 시험: 모든 `src/app/api/cron/*/route.ts` 가 `withCronRun` 사용.
3. 관리자 API·화면(SPEC §3), 사이드바 메뉴.

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(cron): ADM-F4 모든 크론 실행 기록(withCronRun)·연속 실패 알림·관리자 크론 모니터`
