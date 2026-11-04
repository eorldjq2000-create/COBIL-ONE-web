---
intent: ADM-F5 — 개인정보 요구 처리함(관리자 + 고객사 접수)
risk: high
owns:
  - "apps/admin/src/app/privacy-requests/**"
  - "apps/admin/src/components/privacy/**"
  - "apps/admin/src/app/api/admin/privacy-requests/**"
  - "apps/admin/src/app/api/admin/companies/[code]/dpa-consent/**"
  - "apps/admin/src/lib/privacy/**"
  - "apps/admin/src/components/Sidebar.tsx"
  - "src/app/api/settings/privacy-requests/**"
  - "src/app/[lang]/settings/privacy-requests/**"
  - "src/lib/privacy/**"
  - "src/app/api/cron/privacy-request-deadlines/**"
  - "vercel.json"
  - "src/locales/ko.json"
  - REPORT_ADM-F5.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness && (cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness)
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/privacy-requests/
---

# ADM-F5 — 개인정보 요구 처리함(관리자 + 고객사 접수)

## 할 일
1. 데이터·상태 전이 표(SPEC §1·§2) 순수 함수 + 시험(허용 전이, history append-only, 원문 개인정보 미저장).
2. 기한: 접수일+10일(KST 역일). 법령상 기산·공휴일 처리가 다르면 open(사장님/법무 확인).
3. 관리자 API·화면, 고객앱 설정 화면(고객사 관리자 — 자기 회사만, i18n 키 ko.json 만), 기한 알림 크론(F4 헬퍼 있으면 사용).
4. 파기 확인서 PDF: 기존 PDF 유틸 재사용(grep `jspdf`/`exportElementToPdf`).
5. DPA 동의 이력 조회: 고객앱 가입 시 DPA 동의 저장 위치를 grep 으로 찾아 읽기 전용 API.

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(privacy): ADM-F5 개인정보 요구 처리함 — 접수·10일 기한·상태 이력·파기 확인서·DPA 동의 이력`
