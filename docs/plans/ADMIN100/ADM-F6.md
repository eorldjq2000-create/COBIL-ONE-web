---
intent: ADM-F6 — 고객 대신 보기(읽기 전용·동의·시간 제한)
risk: high
owns:
  - "src/lib/api-auth.ts"
  - "src/lib/api-auth*.test.ts"
  - "src/lib/impersonation/**"
  - "src/app/api/settings/support-access/**"
  - "src/app/[lang]/settings/support-access/**"
  - "src/components/layout/ImpersonationBanner.tsx"
  - "apps/admin/src/app/api/admin/impersonation/**"
  - "apps/admin/src/components/companies/**"
  - "apps/admin/src/lib/impersonation/**"
  - "src/locales/ko.json"
  - REPORT_ADM-F6.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness && (cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness)
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/impersonation/
---

# ADM-F6 — 고객 대신 보기(읽기 전용·동의·시간 제한)

## 할 일 (SPEC §1~§4 — 순서 지킬 것)
1. **서버 강제부터:** `verifyUser` 의 `imp` claim 분기(GET 외 403, 차단 목록 GET 403, 세션 상태 확인) + 시험. 이게 통과하기 전엔 발급 경로를 만들지 않는다.
2. 고객앱 grant 발급·취소·강제 종료 API·설정 화면·배너.
3. 관리자 시작(MFA 재확인)·종료·세션 목록, 이벤트 기록.
4. 클라이언트 SDK 직접 쓰기 경로 조사 → 규칙 변경 목록(고치지 않음).
- SPEC open(가상 uid 충돌)은 1단계에서 확인해 REPORT.

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(admin): ADM-F6 고객 대신 보기 — 서버 강제 읽기 전용·동의 코드·시간 제한·MFA 재확인·전 경로 감사`
