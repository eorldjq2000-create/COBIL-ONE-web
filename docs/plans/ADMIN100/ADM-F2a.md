---
intent: ADM-F2a — 매출 지표 계산·월 스냅샷 크론
risk: high
owns:
  - "apps/admin/src/lib/revenue/**"
  - "apps/admin/src/app/api/admin/revenue/**"
  - "apps/admin/src/app/api/cron/revenue-snapshot/**"
  - "apps/admin/vercel.json"
  - REPORT_ADM-F2a.md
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

# ADM-F2a — 매출 지표 계산·월 스냅샷 크론

## 할 일
1. SPEC §1 지표를 순수 함수(`lib/revenue/metrics.ts`)로 + 단위시험(연 결제 ÷12, 환불 차감, KST 월 경계, 체험 전환 30일 경계).
2. MRR 월 환산이 결제 문서(`payment_id, amount, purchased_modules, buyer_type, paid_at`)와 요금표로 가능한지 먼저 확인 — 불가하면 "결제액 기준 MRR"로 구현하고 open.
3. `AdminMetrics/monthly_YYYYMM` 스냅샷(기존 문서 구조 확인), 크론(당월만 재계산, 지난달 확정 불변), 재계산 API(사유 필수·감사로그).

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(admin): ADM-F2a 매출 지표 순수 함수·월 스냅샷 크론(확정 월 불변)`
