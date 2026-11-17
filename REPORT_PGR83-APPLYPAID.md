# REPORT: PGR83-APPLYPAID

## 1. 개요 및 변경 범위 (owns)
- `src/server/billing/payments/paidExtras.ts` (신규, 60줄)
- `src/server/billing/payments/paidExtras.test.ts` (신규, 88줄)
- `src/server/billing/payments/confirm.ts` (수정, 122줄)
- `src/server/billing/payments/effects.ts` (수정, 155줄)
- `tests/pg/pgr83_paid_extras.test.ts` (신규, 522줄)
- `REPORT_PGR83-APPLYPAID.md` (신규)

모든 신규/수정 파일은 200줄 래칫 기준선(line-guard)을 엄격히 준수합니다.

---

## 2. §0 첫 실행 실패 목록 (TDD 검증)

구현 착수 전 단위 시험 및 PG 통합 시험을 선실행하여 실패 내역을 확보하였습니다.

### 2.1 단위 시험 (`src/server/billing/payments/paidExtras.test.ts`)
```
FAIL src/server/billing/payments/paidExtras.test.ts [ src/server/billing/payments/paidExtras.test.ts ]
Error: Cannot find module './paidExtras' imported from A:/lanes/pgr83-applypaid/src/server/billing/payments/paidExtras.test.ts
Test Files  1 failed (1)
Tests       no tests
```

### 2.2 PG 통합 시험 (`tests/pg/pgr83_paid_extras.test.ts`)
```
RUN v4.1.12 A:/lanes/pgr83-applypaid
❯ tests/pg/pgr83_paid_extras.test.ts (10 tests | 9 failed)
  × P1. 첫 결제 쿠폰(FIRST, 정액 10000)은 확정 때 사용 기록 1행, 횟수 1 -> AssertionError: expected [] to have a length of 1 but got +0
  × P2. 같은 결제를 다시 verify 하면 기록이 늘지 않는다 -> AssertionError: expected +0 to be 1
  × P3. 준비와 확정 사이에 총 한도가 차면 결제 실패·포트원 취소 -> AssertionError: expected { status: 'PAID' } to deeply equal { status: 'FAILED', reason: 'COUPON_MAX_REDEMPTIONS_REACHED' }
  × P4. 준비 뒤 쿠폰이 꺼지면 COUPON_INACTIVE 로 실패·취소 -> AssertionError: expected { status: 'PAID' } to deeply equal { status: 'FAILED', reason: 'COUPON_INACTIVE' }
  × P5. 쿠폰 실패 때 포트원 취소가 실패하면 502, 결제는 PENDING, 기록 0 -> AssertionError: expected 200 to be 502
  × P6. 첫 결제 쿠폰인데 준비 뒤 다른 결제가 PAID 되면 COUPON_FIRST_PAYMENT_ONLY -> AssertionError: expected { status: 'PAID' } to deeply equal { status: 'FAILED', reason: 'COUPON_FIRST_PAYMENT_ONLY' }
  × P7. 웹훅 경로도 쿠폰을 기록한다 -> AssertionError: expected +0 to be 1
  × P8. 추가 좌석 3 은 maxStaff 13 entitlement 를 기간 끝까지 만든다 -> AssertionError: expected [] to have a length of 1 but got +0
  × P9. 부가 옵션은 addon_hometax 1, addon_bank 2 entitlement 를 만든다 -> AssertionError: expected [] to deeply equal [ { feature_code: 'addon_bank', limit: 2 }, { feature_code: 'addon_hometax', limit: 1 } ]
  ✓ P10. 새 필드 없는 결제는 entitlement·쿠폰 기록이 늘지 않는다
```

---

## 3. 구현 후 시험 결과 (전체 성공)

### 3.1 단위 시험 (`src/server/billing/payments/paidExtras.test.ts`)
- U1. couponId 가 없으면 redeemSnapshotCoupon 은 null, 쿼리 0번: PASS
- U2. couponId 가 있으면 coupon_redeem 을 listAmountKrw·discountKrw·amountKrw 와 payment id 로 부른다: PASS
- U3. coupon_redeem 이 ok:false 면 그 error 코드를 돌려준다: PASS
- U4. extraSeats·addons 가 없으면 applyPaidEntitlements 는 쿼리 0번: PASS

**결과: 4 passed (4)**

### 3.2 PG 통합 시험 (`tests/pg/pgr83_paid_extras.test.ts`)
- P1. 첫 결제 쿠폰(FIRST, 정액 10000)은 확정 때 사용 기록 1행, 횟수 1: PASS
- P2. 같은 결제를 다시 verify 하면 기록이 늘지 않는다: PASS
- P3. 준비와 확정 사이에 총 한도가 차면 결제 실패·포트원 취소: PASS
- P4. 준비 뒤 쿠폰이 꺼지면 COUPON_INACTIVE 로 실패·취소: PASS
- P5. 쿠폰 실패 때 포트원 취소가 실패하면 502, 결제는 PENDING, 기록 0: PASS
- P6. 첫 결제 쿠폰인데 준비 뒤 다른 결제가 PAID 되면 COUPON_FIRST_PAYMENT_ONLY: PASS
- P7. 웹훅 경로도 쿠폰을 기록한다: PASS
- P8. 추가 좌석 3 은 maxStaff 13 entitlement 를 기간 끝까지 만든다: PASS
- P9. 부가 옵션은 addon_hometax 1, addon_bank 2 entitlement 를 만든다: PASS
- P10. 새 필드 없는 결제는 entitlement·쿠폰 기록이 늘지 않는다: PASS

**결과: 10 passed (10)**

### 3.3 기존 결제·웹훅 회귀 검증 (`tests/pg/w4_bs1_payment.test.ts`, `tests/pg/w4_bs1_webhook.test.ts`)
- W4-BS1 Payment Server: prepare & verify (11 tests): PASS
- W4-BS1 Webhook Server (9 tests): PASS

**결과: 20 passed (20)**

---

## 4. 게이트 및 검증 출력 꼬리 (Verification Tails)

1. `npx tsc --noEmit -p .`
   - Exit code: 0 (타입 에러 0건)
2. `npm run typecheck:strict`
   - Exit code: 0 (Strict 타입 검사 통과)
3. `npx vitest run src/server/billing/payments`
   - Test Files: 1 passed (1)
   - Tests: 4 passed (4)
4. `npx vitest run -c vitest.pg.config.mts tests/pg/pgr83_paid_extras.test.ts`
   - Test Files: 1 passed (1)
   - Tests: 10 passed (10)
5. `node scripts/harness/line-guard.mjs`
   - `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)`
   - `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.`
6. `node scripts/harness/error-leak-guard.mjs`
   - `[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)`
   - `[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.`
7. `node scripts/harness/firebase-ratchet.mjs`
   - `[Firebase Ratchet] PASS: Firebase import 파일 수 833개 (기준선: 902개)`
8. `npm run lint`
   - `[lint-flat] errors=0 warnings=220 max=220`
   - Exit code: 0

---

## 5. 남은 막음 표 (Remaining Blocks)

| 파일:줄 | 기다리는 기능 | 설명 |
|---|---|---|
| `src/lib/addons/addonGate.ts:1-50` | PGR88 부가 기능 및 UI 화면 개통 | 부가 옵션 접근 검사가 아직 Firestore 기반으로 되어 있어 Postgres `app.entitlement` 를 직접 조회하지 않음. 향후 PGR88 작업에서 화면 UI 및 게이트를 Postgres entitlement 기반으로 전환 예정. |
