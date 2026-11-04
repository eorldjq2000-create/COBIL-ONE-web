---
intent: C3 ADM-REFUND — 사장님 결정(2026-10-06 코빌원 카드 5 B "개인 플랜 + 7일 청약철회", 카드 6 A "월 구독 당월 미환불 + 결제 후 7일 내 미사용 전액 환불")의 관리자앱 쪽. 고객이 요청한 구독 환불을 최고관리자가 승인·반려하고, 재량 없는 소비자 철회는 24시간 뒤 자동 승인. 기존 토큰 환불(approveTokenRefund) 구조를 그대로 재사용. 덧붙여 관리자 환불 회수 목록에서 빠진 qms 보강. 설계: docs/design/PAYMENTS_POLICY_DESIGN_20261006.md §1.1(스키마 고정)·§1.5·§2 카드 5·6·§7 머리말 공통 규칙·§7 "C3 ADM-REFUND"(Opus 설계, 클로드가 _next 에서 복사).
risk: high
owns:
  - docs/design/PAYMENTS_POLICY_DESIGN_20261006.md
  - src/lib/billing/refundModules.ts
  - src/lib/billing/refundModules.test.ts
  - src/app/api/admin/refund/route.ts
  - src/lib/billing/refundRequiredStatuses.ts
  - src/components/Sidebar.tsx
  - src/app/api/cron/expire-subscriptions/route.ts
  - src/app/api/cron/expire-subscriptions/route.test.ts
  - src/lib/testing/strictTx.ts
  - src/lib/billing/subscriptionRefundPlan.ts
  - src/lib/billing/subscriptionRefundPlan.test.ts
  - src/lib/billing/subscriptionRefund.ts
  - src/lib/billing/subscriptionRefundTypes.ts
  - src/lib/billing/subscriptionRefundApprove.ts
  - src/lib/billing/subscriptionRefundReject.ts
  - src/lib/billing/subscriptionRefundAuto.ts
  - src/lib/billing/subscriptionRefund.test.ts
  - src/lib/billing/subscriptionRefund.approve.test.ts
  - src/lib/billing/subscriptionRefund.reject.test.ts
  - src/lib/billing/subscriptionRefund.auto.test.ts
  - src/app/api/admin/subscription-refunds/route.ts
  - src/app/api/admin/subscription-refunds/route.test.ts
  - src/app/api/admin/refund/route.test.ts
  - src/app/api/admin/refund/route.billing.test.ts
  - src/app/subscription-refunds/page.tsx
  - src/components/billing/SubscriptionRefundTable.tsx
  - REPORT_ADM_REFUND.md
owns_source: 설계 §7 C3 의 owns(기존 7 + 신규) 그대로. 엄격 트랜잭션 목 원본은 MY-DB `A:/안티그래비티/코빌원/MY-DB/src/lib/billing/testing/strictTx.ts` — 읽어서 `src/lib/testing/strictTx.ts` 로 같은 내용 복사(앱 간 import 금지). 토큰 환불 원형 `src/lib/tokens/tokenRefund.ts:36-125`(이 저장소)
verify: npm run typecheck && npx vitest run src/lib/billing src/lib/testing src/app/api/admin/subscription-refunds src/app/api/admin/refund src/app/api/cron/expire-subscriptions && node scripts/harness/line-guard.mjs
attempt: 2
prior_failure:
  - 1차(c69b8b6) 클로드 검수 반려 — ① subscriptionRefund.ts 272줄(200줄 규칙 위반) ② 결제 환불 승인 경로 테스트가 2건뿐(설계 §7 C3 변형 입력 11종 대부분 누락: INITIAL·MID_TERM·RENEWAL 승인, 태그 취소 있음 → PG 0, 취소 가능액 부족 502, 403, 크레딧 409, 리스 409, 자동 승인 규칙, qms) ③ verify 의 eslint 는 이 저장소에 설정이 없어 계약 오류였음(클로드 잘못 — 이번 verify 에서 뺌)
open:
  - none
---

# attempt 2 — 이것만 (1차 커밋 위에 이어서)
1. `subscriptionRefund.ts`(272줄)를 **동작 변경 없이** 200줄 이하 파일들로 나눈다(예: `subscriptionRefundApprove.ts`·`subscriptionRefundReject.ts`·`subscriptionRefundAuto.ts` + 기존 파일은 재수출). 호출부 import 는 그대로 동작해야 한다. `SubscriptionRefundTable.tsx`(198줄)는 그대로.
2. 테스트 보강 — **새 파일** `src/lib/billing/subscriptionRefund.approve.test.ts`·`subscriptionRefund.reject.test.ts`·`subscriptionRefund.auto.test.ts`(각 200줄 이하), 엄격 tx 목(`src/lib/testing/strictTx.ts`)과 PortOne 목으로 설계 §7 C3 "테스트 변형 입력"을 **전부**: INITIAL 승인(cancelPaymentV2 1회·모듈 회수·자동결제 끔·크레딧 복원) / MID_TERM(추가 모듈만 회수·좌석 복귀) / RENEWAL(만료일 = 현재 − (new−previous), 과거면 EXPIRED) / 결제 정보에 `SUB_REFUND:{requestId}` 취소가 이미 있음 → cancelPaymentV2 0회·마무리만 / 취소 가능액 < 금액 → 502·리스 뒤 쓰기 0 / 최고관리자 아님 403·쓰기 0(라우트 테스트) / 크레딧 결제 409 / 반려 사유 없음·201자 400 / 리스 10분 안 반려 409 / 자동 승인: 24h 미만 제외·사업자 규칙 제외·1회 최대 3건 / qms 포함 결제 회수. 거절 경로는 **쓰기 0회·PG 호출 0회** 단언. 각 테스트에 `set()` 데이터 점 키·undefined 없음 단언 헬퍼.
3. 커밋 메시지: `test(admin-billing): C3 attempt2 구독 환불 파일 분할(200줄)·승인/반려/자동 승인 변형 입력 테스트 보강`

# C3 ADM-REFUND — 관리자앱 구독 환불

포그라운드로만. `npm install` 금지. **먼저 설계 문서 §1.1·§1.5·§2 카드 5·6·§7 머리말 공통 규칙·§7 C3 를 끝까지 읽고 그대로 구현하라.** 재해석 금지. 이 저장소의 `AGENTS.md` 도 읽어라. 설계와 다르게 해야 하면 멈추고 REPORT.

## 작업 = 설계 §7 C3 "작업" 1~7 그대로
1. `refundModules.ts` 허용목록에 `qms`.
2. `subscriptionRefundPlan.ts`(순수): charge_kind(INITIAL·MID_TERM·RENEWAL·SAME_CONFIG)별 되돌림 → 회사·사용자 update 맵(점 경로는 update 에만, set 금지).
3. `subscriptionRefund.ts`: list / approve(토큰 환불 구조: 리스 → getPaymentInfoV2 → 사유 태그 `SUB_REFUND:{requestId}` 취소 감지 → 없으면 cancelPaymentV2 → 마무리 트랜잭션 재읽기 후 쓰기 + 크레딧 복원 → 커밋 뒤 인앱 알림) / reject(사유 1~200자, 리스 10분) / autoApproveOverdueConsumer(now, limit 3).
4. 라우트 GET/POST `/api/admin/subscription-refunds`(최고관리자만 — 토큰 환불과 같은 판정) + 화면 `/subscription-refunds` + 표 + 사이드바 "구독 환불".
5. `expire-subscriptions` 끝에 자동 승인 호출(maxDuration 60), 실패는 다른 처리에 무영향.
6. 수동 환불 라우트: MID_TERM 이면 added_modules 로 회수, 공통으로 자동결제 끔 필드(설계 §1.1 이름).
7. `refundRequiredStatuses` 에 설계의 3개 상태 추가.

## 테스트 = 설계 §7 C3 "테스트 변형 입력" 전부
INITIAL 승인(PG 1회·모듈 회수·자동결제 끔·크레딧 복원) / MID_TERM(추가분만·좌석 복귀) / RENEWAL(만료일 = 현재 − (new−previous), 과거면 EXPIRED) / 이미 태그 취소 있음 → PG 취소 0회 / 취소 가능액 < 금액 → 502·리스 뒤 쓰기 0 / 최고관리자 아님 403·쓰기 0 / 크레딧 결제 409 / 반려 사유 없음 400 / 리스 중 반려 409 / 자동 승인: 24h 미만·사업자 규칙 제외, 1회 3건 / qms 포함 결제 회수 / 엄격 tx(쓰기 뒤 get throw). **실제 PortOne 호출 금지 — 목만.**

## 금지
설계 §7 공통 규칙 전부(200줄, 기존 단언 약화 금지, typeof SDK 분기 금지, error-leak, KST 헬퍼) + MY-DB 저장소 수정 금지 + 규칙·인덱스 변경·배포 금지 + 하네스 전체 실행·push 금지 + 금고 접근 금지.

## 끝
verify 통과 후 owns 만 add 해서 `git -c core.hooksPath=/dev/null commit -m "feat(admin-billing): C3 구독 환불 승인·반려·소비자 철회 24시간 자동 승인(토큰 환불 구조 재사용, 사유 태그 멱등), 수동 환불 MID_TERM 회수·자동결제 끔, 환불 회수 목록 qms 추가"`
`REPORT_ADM_REFUND.md`: 설계 대비 구현 표, verify 끝 10줄.
