# REPORT_PGR79-SUPERSEDE

## 1. §0 실패 기록 (구현 전 사전 검증 실패)
구현 전 `tests/pg/pgr79_supersede.test.ts`를 작성하고 실행했을 때, prepare의 이전 대기 건 대체 및 confirm의 자동 취소 미구현으로 인해 S1, S3가 계획대로 실패함을 확인했습니다:

```
 FAIL  tests/pg/pgr79_supersede.test.ts > PGR79 Supersede: 이전 결제 대기 대체 및 지연 결제 자동 취소 > S1 새 결제 준비는 이전 구독 결제 대기 건을 SUPERSEDED 로 닫고 알림은 만들지 않는다
AssertionError: expected 'PENDING' to be 'FAILED' // Object.is equality

Expected: "FAILED"
Received: "PENDING"
 ❯ tests/pg/pgr79_supersede.test.ts:60:26

 FAIL  tests/pg/pgr79_supersede.test.ts > PGR79 Supersede: 이전 결제 대기 대체 및 지연 결제 자동 취소 > S3 대체된 건이 뒤늦게 결제되면 자동 취소되고 효과 0
AssertionError: expected { status: 'PAID' } to deeply equal { status: 'FAILED', …(2) }

- Expected
+ Received

  {
-   "alreadyProcessed": true,
-   "reason": "LATE_PAYMENT_CANCELLED",
-   "status": "FAILED",
+   "status": "PAID",
  }
 ❯ tests/pg/pgr79_supersede.test.ts:101:30

 Test Files  1 failed (1)
      Tests  2 failed | 3 passed (5)
```

## 2. 변경 파일 및 라인 (owns 범위 준수)
모든 수정은 `PLAN.md`에 명시된 `owns` 파일 8개 범위 내에서만 이루어졌으며, 200줄 래칫을 엄격히 준수했습니다:

- `src/server/billing/payments/prepare.ts:24-73`:
  - 상점 ID 검사 직후 회사 단위 advisory transaction lock 획득
  - 결제 대기 행(`app.payment`, kind='SUBSCRIPTION', renewal_key IS NULL, status='PENDING') `FOR UPDATE` 선행 잠금
  - 구독 행(`app.subscription`) `FOR UPDATE` 후행 잠금 (confirm과 동일한 잠금 순서 준수)
  - 잠금 내부에서 견적 계산(`calculateQuote`) 수행
  - 이전 PENDING 구독 결제 행을 `status='FAILED', failure_reason='SUPERSEDED'`로 원자적 대체
  - 연관된 인보이스(`app.subscription_invoice`)를 `status='VOID'` 처리 (알림 outbox 이벤트 미발행)
- `src/server/billing/payments/confirm.ts:45`:
  - `row.status === 'FAILED'` 조건 분기 대상을 `EXPIRED_UNPAID` 및 `SUPERSEDED`로 확장하여 뒤늦게 완료된 결제 건 포트원 자동 취소 및 `LATE_PAYMENT_CANCELLED` 응답
- `tests/pg/pgr79_supersede.test.ts:1-137`:
  - S1~S5 5가지 검증 시나리오 작성 (신규 파일, 137줄)
- `tests/pg/w4_bs2_reconcile.test.ts:23, 37-39, 283`:
  - 8번 테스트의 p1을 회사 B 결제로 준비하여 supersede로 인한 PENDING 상태 보존 검증 (324줄, 줄 수 증감 +3줄로 0~+4 한도 준수)
- `src/app/[lang]/settings/billing/components/TokenQuoteSummary.tsx:85, 95, 119, 131`:
  - 모바일 375px 대응 레이아웃 보정 (`flex flex-col sm:flex-row`, 바꾸기 버튼 `min-h-11 w-full sm:w-auto`, 충전 버튼 `w-full sm:w-auto justify-center`)
- `src/app/[lang]/settings/billing/components/CouponInput.tsx:99, 105`:
  - 모바일 터치 타겟 보정을 위해 입력창 및 적용 버튼에 `min-h-11` 적용
- `src/app/[lang]/settings/billing/components/__tests__/tokenQuoteSummary.ui.test.tsx:105-116`:
  - 375px 모바일 터치 타겟 크기 검증 it 추가 (117줄)
- `REPORT_PGR79-SUPERSEDE.md`: 완료 보고서 작성

## 3. verify 실행 결과 (끝 20줄)
```
 RUN  v4.1.12 A:/lanes/pgr79-supersede

(node:25084) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  6 passed (6)
      Tests  40 passed (40)
   Start at  01:54:08
   Duration  1.15s (transform 338ms, setup 0ms, import 818ms, tests 169ms, environment 790ms)


 RUN  v4.1.12 A:/lanes/pgr79-supersede


 Test Files  11 passed (11)
      Tests  79 passed (79)
   Start at  01:54:11
   Duration  26.92s (transform 785ms, setup 0ms, import 4.31s, tests 20.74s, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 1443 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=220 max=220
```

## 4. §4 해당 사항
- verify 대상 기존 PG 빌링 테스트 10개 파일 모두 회귀 없이 100% PASS (79 passed).
- 단언 삭제, 임계값 완화, skip 처리 없이 본래 검증 계약 완전 충족.

## 5. 검수자 핵심 확인 지점
1. `src/server/billing/payments/prepare.ts:24-40`:
   - Advisory lock → Payment PENDING `FOR UPDATE` → Subscription `FOR UPDATE` 순서 준수 (confirm과 교착 방지)
2. `src/server/billing/payments/confirm.ts:45`:
   - `(row.failure_reason === 'EXPIRED_UNPAID' || row.failure_reason === 'SUPERSEDED')` 조건 및 ponytail 주석 보존
3. `tests/pg/w4_bs2_reconcile.test.ts:283`:
   - 8번 테스트에서 p1을 회사 B의 독립 결제로 준비하여 격리 및 reconcile 500 내결함성 검증
