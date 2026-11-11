# REPORT: PGR67-BILLNOTI 결제 알림을 고객 알림함으로

## 1. 바뀐 파일과 줄 수
- `db/migrations/0059_billing_notification_trigger.sql` (신규, 68줄)
- `src/server/groupware/w4/notifications.ts` (수정, 94줄, ALLOWED_PREFIXES 에 `'/billing'` 1줄 추가)
- `tests/pg/pgr67_billing_notify.test.ts` (신규, 190줄)
- `REPORT_PGR67-BILLNOTI.md` (신규)

## 2. §0 구현 전 실패 내역
§1 마이그레이션 적용 전 `tests/pg/pgr67_billing_notify.test.ts` 실행 결과:
- 실패 테스트 (5건):
  - `B1`: `payment_failed` outbox insert 시 알림 생성 실패 (expected 1, got 0)
  - `B2`: `renewal_price_increase` outbox insert 시 알림 생성 실패 (expected 1, got 0)
  - `B3`: `payment_refunded` outbox insert 시 알림 생성 실패 (expected 1, got 0)
  - `B7`: prepare -> 금액 위변조 verify(FAILED) 실제 결제 흐름 알림 생성 실패 (expected noti defined, got undefined)
  - `B8`: B1 알림 미생성으로 인한 read 테스트 실패
- 성공 테스트 (3건):
  - `B4`: 중복 insert 시 변동 없음 (0 -> 0)
  - `B5`: 타 topic 알림 미생성 (0 -> 0)
  - `B6`: 만료된 권한자 알림 미생성 (0 -> 0)

(참고: §1 적용 후 §2 적용 전에는 B1~B7 통과, B8만 `/billing` 경로 미허용으로 `expected 200 got 400` 실패 후 §2에서 완전 통과)

## 3. verify 단계별 실행 결과

### 1) TypeScript 타입 검사
- 명령: `npx tsc --noEmit -p .`
- 결과: exit 0 (에러 0건)

### 2) Vitest 대상 테스트 (9개 파일 전수 통과)
- 명령: `npx vitest run -c vitest.pg.config.mts tests/pg/pgr67_billing_notify.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/w4_bs2_refund.test.ts tests/pg/w4_bs2_refund_fix.test.ts tests/pg/w4_bs2_refund_reconcile.test.ts tests/pg/w4_bs2_autopay_renewal.test.ts tests/pg/w4_bs2_reconcile.test.ts tests/pg/w4_g_helpdesk.test.ts`
- 결과: exit 0 (Test Files: 9 passed / Tests: 66 passed)
  - `tests/pg/pgr67_billing_notify.test.ts`: 8 passed
  - `tests/pg/w4_bs1_payment.test.ts`: 13 passed
  - `tests/pg/w4_bs1_webhook.test.ts`: 14 passed
  - `tests/pg/w4_bs2_refund.test.ts`: 8 passed
  - `tests/pg/w4_bs2_refund_fix.test.ts`: 4 passed
  - `tests/pg/w4_bs2_refund_reconcile.test.ts`: 4 passed
  - `tests/pg/w4_bs2_autopay_renewal.test.ts`: 4 passed
  - `tests/pg/w4_bs2_reconcile.test.ts`: 6 passed
  - `tests/pg/w4_g_helpdesk.test.ts`: 5 passed

### 3) 200줄 래칫 검사 (Line Guard)
- 명령: `node scripts/harness/line-guard.mjs`
- 결과: exit 0 (200줄 초과 파일 개수: 0, 기준선: 0)

### 4) Lint 검사
- 명령: `npm run lint`
- 결과: exit 0 (errors=0, warnings=206 max=220)

## 4. 남은 막음 표
없음
