---
intent: ADM-F7b — 요율 버전 문서·고객앱 날짜별 조회·관리자 발행 화면
risk: high
owns:
  - "src/lib/payroll/**"
  - "src/lib/statutory/**"
  - "apps/admin/src/app/statutory-rates/**"
  - "apps/admin/src/app/api/admin/statutory-rates/**"
  - "apps/admin/src/lib/statutory/**"
  - "apps/admin/src/components/Sidebar.tsx"
  - REPORT_ADM-F7b.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness && (cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness)
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/statutory-rates/
---

# ADM-F7b — 요율 버전 문서·고객앱 날짜별 조회·관리자 발행 화면

## 할 일 (SPEC §2~§5)
1. `getStatutoryRates(kind, date)`(캐시·번들 기본값 폴백) + 급여 계산이 날짜로 조회. 회귀 시험: 번들값 결과 = 기존.
2. 관리자: 버전 초안·검증·미리보기(샘플 5건 현행 vs 새 버전)·발행(불변). 간이세액표는 Storage JSON + sha256.
3. 선행: ADM-F7a.

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(payroll): ADM-F7b 법정 요율 버전 관리 — 적용일별 조회·번들 폴백·관리자 검증·미리보기·발행`
