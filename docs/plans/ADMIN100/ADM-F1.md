---
intent: ADM-F1 — 고객사 360 개요 탭
risk: medium
owns:
  - "apps/admin/src/app/companies/**"
  - "apps/admin/src/components/companies/**"
  - "apps/admin/src/app/api/admin/companies/[code]/overview/**"
  - "apps/admin/src/app/api/admin/companies/[code]/notes/**"
  - "apps/admin/src/hooks/useCompanyOverview.ts"
  - REPORT_ADM-F1.md
verify: cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/customer-360/
---

# ADM-F1 — 고객사 360 개요 탭

## 할 일
1. 착수 전: SPEC §1 의 각 컬렉션에 company_code(또는 동등) 필드가 있는지 grep·코드로 확인 → 없는 카드는 빼고 REPORT open.
2. overview API(서버 병렬 읽기, 각 limit, 부분 실패 허용), notes API(감사로그).
3. 회사 상세 첫 탭 "개요" 카드 그리드, 카드별 "전체 보기" 링크, 개인정보 마스킹.
4. 시험: SPEC §4.

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(admin): ADM-F1 고객사 360 개요 탭 — 구독·결제·환불·사용량·티켓·장애·오류·접속·연동·메모`
