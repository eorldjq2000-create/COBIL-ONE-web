# F11 쿠폰·프로모션·추천인 — SPEC
## 1. 데이터
`Coupons/{code}`: `{type:'PERCENT'|'AMOUNT', value, applies:'FIRST'|'RECURRING', months?, modules?:string[], max_redemptions, per_company_limit(기본 1), starts_at, ends_at, active}`. `CouponRedemptions/{code}_{cc}_{paymentId}`(결정적 id → 멱등). 추천: `Companies/{cc}.referral_code`, `Referrals/{newCc}` `{referrer_cc, status, credited_at}`.
## 2. 결제 연동 (고객앱 결제 준비 경로 — `src/app/api/portone/*` prepare 계열 확인)
prepare 시 쿠폰 검증·**서버 금액 계산**(요금표 기준 − 할인, 0원 이하 금지) → `PendingPayments` 에 `coupon_code, discount` 저장 → 결제 검증(verify) 시 포트원 실금액 = 저장 금액 확인 → 트랜잭션에서 Redemption 생성(이미 있으면 재사용). 실패·환불 시 Redemption 상태 되돌림.
## 3. 관리자 화면
`/coupons`: 목록·생성·비활성, 사용 내역. 추천 현황.
## 4. 시험
할인 계산(정률 반올림 규칙 — 원 단위 절사), 기간·한도·회사당 1회, 동시 2건 결제 시 한도 초과 0, verify 금액 불일치 거부, 환불 시 복원.
## open
추천 크레딧 금액·지급 시점(첫 결제 후 몇 일), 세금계산서 발행 금액(할인 후 금액) — 사장님 결정.

## 공통
- 경로는 MERGE-ADMIN 이후 `apps/admin/src/...`. 인증 `verifyAdmin` + MFA 세션. 쓰기 API 는 zod·`AdminLogs` 감사(비밀 마지막 4자리)·레이트리밋·공통 오류 응답.
- 관리자 앱 i18n 없음. 고객앱에 화면이 생기면 `t()` + ko.json 만(D3). 파일 ≤199줄.
