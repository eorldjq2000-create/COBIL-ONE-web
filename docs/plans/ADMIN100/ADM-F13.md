---
intent: ADM-F13 — 구독료 세금계산서 발행
risk: high
owns:
  - "apps/admin/src/app/subscription-invoices/**"
  - "apps/admin/src/app/api/admin/subscription-invoices/**"
  - "apps/admin/src/app/api/cron/subscription-invoices/**"
  - "apps/admin/src/lib/subscriptionInvoice/**"
  - "apps/admin/vercel.json"
  - "apps/admin/src/components/Sidebar.tsx"
  - REPORT_ADM-F13.md
verify: cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/subscription-tax-invoice/
---

# ADM-F13 — 구독료 세금계산서 발행

## 할 일 (SPEC §1~§5) — 선행: TI-3(고객앱 발행 흐름) + MERGE-ADMIN 공통 폴더
1. 공급가·세액 계산(고객앱과 같은 절사) + 시험, 결정적 id 멱등.
2. 발행 크론·환불 수정 발행·재시도·FAILED 알림(F4).
3. 키 없으면 PROVIDER_NOT_CONFIGURED 목록(가짜 발행 금지).
- SPEC open(공급자 정보 위치·발행 시점)은 결정 전엔 "결제 즉시 + businessInfo.ts" 로 하되 REPORT 에 명시.

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(admin): ADM-F13 구독료 세금계산서 — 결제당 1건 멱등 발행·환불 수정 발행·키 없음 대기 목록`
