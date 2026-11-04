---
intent: ADM-F2b — 매출 대시보드 화면
risk: low
owns:
  - "apps/admin/src/app/revenue/**"
  - "apps/admin/src/components/revenue/**"
  - "apps/admin/src/hooks/useRevenue.ts"
  - "apps/admin/src/components/Sidebar.tsx"
  - REPORT_ADM-F2b.md
verify: cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/revenue-dashboard/
---

# ADM-F2b — 매출 대시보드 화면

## 할 일
SPEC §3: KPI 6장, 12개월 MRR 구성 막대, 모듈별 표, CSV 내보내기, 사이드바 메뉴. 차트 라이브러리가 관리자 앱에 없으면 추가하지 말고 표·CSS 막대로 만들고 open(의존성 추가는 사장님 결정).

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(admin): ADM-F2b 매출 대시보드 화면(KPI·12개월 추이·모듈별·CSV)`
