---
intent: ADM-F9 — 점검 예약·사전 배너·미리보기
risk: medium
owns:
  - "apps/admin/src/components/dashboard/**"
  - "apps/admin/src/app/api/admin/system/**"
  - "apps/admin/src/app/api/cron/maintenance-schedule/**"
  - "apps/admin/vercel.json"
  - "src/components/layout/MaintenanceNoticeBanner.tsx"
  - "src/app/[lang]/maintenance-preview/**"
  - "src/contexts/AuthContext.tsx"
  - "src/locales/ko.json"
  - REPORT_ADM-F9.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness && (cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness)
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/maintenance-schedule/
---

# ADM-F9 — 점검 예약·사전 배너·미리보기

## 할 일 (SPEC §1~§4)
1. `schedules` 필드·검증(겹침 거부), 크론(매분 불가 플랜이면 고객앱 `minutely-dispatcher` 하위 작업으로 — 그 경우 owns 밖이므로 멈추고 보고).
2. 고객앱 사전 배너(t 키 ko.json 만), 관리자 미리보기 경로(관리자만 접근).

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(admin): ADM-F9 점검 예약 — 자동 시작·종료 크론·고객앱 사전 배너·미리보기`
