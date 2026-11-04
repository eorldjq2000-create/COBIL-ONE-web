---
intent: ADM-F11 — 쿠폰·추천인(서버 금액 재계산·멱등)
risk: high
owns:
  - "src/lib/billing/coupons/**"
  - "src/app/api/portone/**"
  - "src/lib/billing/applySubscriptionPayment.ts"
  - "src/services/billing/**"
  - "apps/admin/src/app/coupons/**"
  - "apps/admin/src/app/api/admin/coupons/**"
  - "apps/admin/src/components/Sidebar.tsx"
  - "src/app/[lang]/settings/billing/**"
  - "src/locales/ko.json"
  - REPORT_ADM-F11.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness && (cd apps/admin && NODE_OPTIONS=--max-old-space-size=8192 npm run harness)
attempt: 1
prior_failure:
  - "next build·tsc 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "firestore.rules·indexes 는 두 앱 단일 원본 — 변경이 필요하면 고치지 말고 REPORT 에 '규칙 변경 목록'으로"
  - "비밀값(키·토큰·시크릿)은 응답·로그·REPORT·커밋 어디에도 원문 금지(마지막 4자리)"
open:
  - none
design:
  - docs/design/admin/coupons/
---

# ADM-F11 — 쿠폰·추천인(서버 금액 재계산·멱등)

## 할 일 (SPEC §1~§4) — 결제 규칙(common-payments) 엄수
1. 할인 계산 순수 함수 + 시험(원 단위 절사, 0원 이하 금지).
2. prepare 경로에서 서버 금액 계산·PendingPayments 저장, verify 에서 포트원 실금액 대조, 트랜잭션 Redemption(결정적 id).
3. 환불 시 Redemption 복원. 관리자 쿠폰 화면.
- SPEC open(추천 크레딧 금액·시점, 세금계산서 금액)은 결정 전엔 **추천 기능 제외**하고 쿠폰만 구현.

## 공통
- **선행: MERGE-ADMIN 완료**(관리자 코드가 `apps/admin/` 에 있어야 함). 아니면 실행하지 말고 "선행 미완료" 보고.
- `design:` 2문서를 먼저 읽는다. 다르면 문서 기준, open 보고. 포그라운드만, 하위 에이전트·push·배포 금지, owns 밖 수정 금지.
- 관리자 앱은 i18n 없음(한국어). 파일 ≤199줄. 쓰기 API 는 zod·감사로그·레이트리밋.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md(수정 파일·verify 끝 10줄·못 한 것·규칙 변경 목록).

커밋 제목: `feat(billing): ADM-F11 쿠폰 — 서버 금액 재계산·포트원 실금액 대조·멱등 사용 기록·관리자 화면`
