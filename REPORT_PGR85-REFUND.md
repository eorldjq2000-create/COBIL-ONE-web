# REPORT_PGR85-REFUND: 환불 때 쿠폰 복원과 추가 좌석·부가 옵션 종료

## 1. 개요 및 변경 내역
- **작업 브랜치**: `rebuild/pgr85-refund`
- **목적**: v2 구독 결제가 운영자 환불로 `COMPLETED` 되면, 해당 청구서의 쿠폰 사용 기록을 `REFUNDED`로 변경하여 쿠폰 잔여 횟수를 복원하고, 해당 결제로 개통된 추가 좌석(`maxStaff`) 및 부가 옵션(`addon_hometax`, `addon_bank`) entitlement(`valid_to = ((billing_period_end + 1)::timestamp at time zone 'Asia/Seoul')`)를 환불 시점(`clock_timestamp()`)으로 즉시 종료 처리.
- **수정/신규 파일 (`owns` 대조)**:
  - [x] `db/migrations/0066_refund_restore_extras.sql` (신설)
  - [x] `tests/pg/pgr85_refund_restore.test.ts` (신설)
  - [x] `REPORT_PGR85-REFUND.md` (신설)

---

## 2. §0 첫 실행 실패 내역 (TDD 검증)
마이그레이션 `0066_refund_restore_extras.sql` 생성 전 `tests/pg/pgr85_refund_restore.test.ts`를 실행하여 의도된 실패(Red)를 확인하였습니다.

```
 RUN  v4.1.12 A:/lanes/pgr85-refund

 ❯ tests/pg/pgr85_refund_restore.test.ts (5 tests | 3 failed) 4729ms
     × F1 환불 완료면 쿠폰 사용 기록이 REFUNDED 가 되고 쿠폰 횟수가 돌아온다 149ms
     × F2 환불 완료면 그 결제로 개통된 추가 좌석·부가 옵션이 지금 끝난다 70ms
     × F4 같은 환불로 finish 를 다시 불러도 쿠폰 횟수는 한 번만 준다 8ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯
 FAIL  tests/pg/pgr85_refund_restore.test.ts > F1 환불 완료면 쿠폰 사용 기록이 REFUNDED 가 되고 쿠폰 횟수가 돌아온다
AssertionError: expected 'ACTIVE' to be 'REFUNDED' // Object.is equality
Expected: "REFUNDED"
Received: "ACTIVE"

 FAIL  tests/pg/pgr85_refund_restore.test.ts > F2 환불 완료면 그 결제로 개통된 추가 좌석·부가 옵션이 지금 끝난다
AssertionError: expected false to be true // Object.is equality
- Expected
+ Received
- true
+ false

 FAIL  tests/pg/pgr85_refund_restore.test.ts > F4 같은 환불로 finish 를 다시 불러도 쿠폰 횟수는 한 번만 준다
AssertionError: expected 1 to be +0 // Object.is equality
- Expected
+ Received
- 0
+ 1
```

- **F1**: 기존 `operator_refund_finish`는 청구서 및 구독만 취소할 뿐 `coupon_redemption`을 갱신하지 않아 `ACTIVE` 유지 실패.
- **F2**: 기존 `operator_refund_finish`는 `entitlement` 종료 로직이 없어 `valid_to <= clock_timestamp()` 불만족 실패.
- **F4**: F1 실패의 연쇄로 쿠폰 `current_uses`가 여전히 1로 남아 0 기대값 불일치 실패.
- **F3, F5**: 환불 거절 분기(F3) 및 고객 컨텍스트 coupon_restore(F5)는 기존 로직상 정상 패스.

---

## 3. §1 마이그레이션 0066 생성 후 시험 결과

### 3-1. 신규 시험 5종 전건 통과 (Green)
- [x] **F1** `'환불 완료면 쿠폰 사용 기록이 REFUNDED 가 되고 쿠폰 횟수가 돌아온다'`: PASS (환불 후 `status='REFUNDED'`, `refunded_at IS NOT NULL`, `current_uses=0`)
- [x] **F2** `'환불 완료면 그 결제로 개통된 추가 좌석·부가 옵션이 지금 끝난다'`: PASS (환불 후 `maxStaff`, `addon_bank` 2행 `valid_to <= clock_timestamp()`, 타 기간 행은 유지)
- [x] **F3** `'환불 거절(REJECTED)이면 쿠폰·좌석은 그대로'`: PASS (환불 거절 시 409 `REFUND_REJECTED`, 쿠폰 `status='ACTIVE'`, `current_uses=1`, `maxStaff` 만료일 유지)
- [x] **F4** `'같은 환불로 finish 를 다시 불러도 쿠폰 횟수는 한 번만 준다'`: PASS (이미 COMPLETED된 환불 재호출 시 `NOOP` 반환 및 쿠폰 횟수 0 불변)
- [x] **F5** `'고객 컨텍스트의 coupon_restore 는 그대로 동작한다'`: PASS (`cobil_app` 세션에서 `coupon_restore` 호출 시 정상 복원 및 재호출 시 `restored: 0`)

### 3-2. 0062와 0066의 `operator_refund_finish` 함수 차이 검증
0062 정의와 0066 재정의 사이의 diff는 계획서에 명시된 대로 아래 3곳만 정확히 변경되었습니다:
1. 주석 추가: `-- 소유자는 슈퍼유저(마이그레이션 러너 postgres)여야 한다: FORCE RLS 표를 회사 컨텍스트 없이 고친다. 소유자 변경 금지.`
2. search_path 보강: `set search_path = app, pg_temp` -> `set search_path = pg_catalog, app, pg_temp`
3. `if v_invoice_id is not null then` 블록 내 2문장 추가:
```sql
      perform app.coupon_restore_for_company(v_company_id, v_invoice_id);

      update app.entitlement e
         set valid_to = clock_timestamp(), updated_at = clock_timestamp()
        from app.subscription_invoice i
       where i.id = v_invoice_id and i.company_id = v_company_id
         and e.company_id = v_company_id and e.subscription_id = i.subscription_id
         and e.feature_code in ('maxStaff', 'addon_hometax', 'addon_bank')
         and e.cancelled_at is null
         and e.valid_to = ((i.billing_period_end + 1)::timestamp at time zone 'Asia/Seoul')
         and e.valid_to > clock_timestamp();
```

---

## 4. 전체 검증 체인 실행 결과 (`verify`)
실행 명령:
`cmd /c "npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr85_refund_restore.test.ts tests/pg/w4_bs2_refund.test.ts tests/pg/w4_bs2_refund_fix.test.ts tests/pg/w4_bs2_refund_reconcile.test.ts tests/pg/pgr70_token_refund.test.ts tests/pg/pgr81_coupon_store.test.ts tests/pg/pgr83_paid_extras.test.ts tests/pg/sec_hardening.test.ts tests/pg/pgr4_i_db.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint"`

- **tsc**: exit code 0 (타입 오류 0건)
- **vitest**:
  ```
   Test Files  9 passed (9)
        Tests  81 passed (81)
     Start at  05:50:06
     Duration  35.99s
  ```
- **line-guard.mjs**:
  ```
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```
- **error-leak-guard.mjs**:
  ```
  [Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
  [Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
  ```
- **npm run lint**:
  ```
  > my-db@1.0.0 lint
  > node scripts/harness/lint-flat.mjs

  [lint-flat] errors=0 warnings=220 max=220
  ```
- **최종 판정**: EXIT 0 (전체 게이트 통과)

---

## 5. 남은 막음 표 (Known Limitations & Scope Boundaries)

| 파일:줄 | 구분 | 내용 |
|---|---|---|
| `db/migrations/0066_refund_restore_extras.sql:138-146` | 한계 (PGR86 예정) | 같은 청구 기간 끝을 가진 결제가 둘 이상이면 entitlement를 결제별로 구분 못 함 (현 v2에는 기간 중간 추가 결제가 없으며 PGR86에서 재검토) |
| `db/migrations/0066_refund_restore_extras.sql:71` | 정책 | 부분 환불 미지원 — 현행 코드가 항상 전액 환불만 처리 (`refund.amount_krw = payment.amount_krw`) |
| `db/migrations/0066_refund_restore_extras.sql:142` | 범위 | 모듈 entitlement(`core`, `scm` 등) 및 무기한(`valid_to IS NULL`) 행은 환불 시 종료하지 않음 (이번 조각 범위 밖) |
| `src/server/billing/addonGate.ts` | 아키텍처 | 부가 옵션 접근 검사 `addonGate.ts`는 현재 Firestore 기반으로 동작 중 |
