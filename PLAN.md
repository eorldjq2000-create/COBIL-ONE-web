---
intent: "PGR73-REFQTY: PGR70 이 app.refund 에 더한 token_qty 열이 민감 열 이름 패턴(token)에 걸려 hiddenColumns 등록 → 감사 등록부(app.audit_redaction_registry) 불일치로 전체 PG 1건 실패. 이 열은 비밀값이 아니라 환불 토큰 수량이므로 이름을 refund_qty 로 바꾸고 숨김 등록을 되돌린다(감사 기록에서 환불 수량이 가려지지 않게)"
risk: medium
base: "074c77c9"
bundle: "PGR70 병합 후 전체 PG 실패 해소용 보정. 진행 중인 다른 계약이 없어 묶을 대상이 없다"
owns:
  - db/migrations/0062_token_purchase.sql
  - src/server/resources/domains/subscription_ai_portal_pay.ts
  - tests/pg/pgr70_token_refund.test.ts
  - REPORT_PGR73-REFQTY.md
owns_source: "클로드 조사(레인 rebuild/pgr35-all HEAD 074c77c9). git grep -n token_qty 결과 전부: db/migrations/0062_token_purchase.sql:8, :9, :397, :455, :460, :462, :495, :504, :505, :545 / src/server/resources/domains/subscription_ai_portal_pay.ts:50 / tests/pg/pgr70_token_refund.test.ts:75. 그 밖의 소스·관리자 앱(apps/admin)·시험에는 없다. 0062 는 push·배포 전(운영은 10-22판 고정)이라 파일 안에서 고친다."
tests_checked: "실패: tests/pg/sensitive_columns_registry.test.ts:107 'DB 등록부에 refund.token_qty 가 등록되어 있어야 합니다'(전체 PG 074c77c9, 1981 통과 1 실패). 지킬 것: tests/pg/pgr3_9_registry.test.ts:299-333(ⓗ 민감 패턴 전수 검사, HIDDEN_PATTERN :35-36 에 qty·refund 없음), tests/pg/pgr70_token_refund.test.ts 전체, w4_bs2_refund 계열."
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run -c vitest.pg.config.mts tests/pg/sensitive_columns_registry.test.ts tests/pg/pgr3_9_registry.test.ts tests/pg/pgr70_token_quote.test.ts tests/pg/pgr70_token_paid.test.ts tests/pg/pgr70_token_debit.test.ts tests/pg/pgr70_token_expiry.test.ts tests/pg/pgr70_token_refund.test.ts tests/pg/w4_bs2_refund.test.ts tests/pg/w4_bs2_refund_fix.test.ts tests/pg/w4_bs2_refund_reconcile.test.ts tests/pg/sec_hardening.test.ts tests/pg/db.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR73-REFQTY refund.token_qty → refund_qty 이름 변경

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- `tests/pg/pgr3_9_registry.test.ts:35-36` HIDDEN_PATTERN 은 열 이름에 `token` 이 들어가면 hiddenColumns 등록을 요구한다. `token_qty` 가 걸려 PGR70 재시도에서 `src/server/resources/domains/subscription_ai_portal_pay.ts:50` `hiddenColumns: ['token_qty'],` 를 넣었다.
- 그러자 `tests/pg/sensitive_columns_registry.test.ts:107` 이 hiddenColumns 와 DB 등록부(`db/migrations/0033_audit_redaction_registry.sql`)의 100% 일치를 요구해 실패했다. 등록부에 넣으면 감사 기록에서 환불 수량이 가려진다 — 비밀값이 아니므로 이름을 바꾸는 것이 맞다.

## §0 할 일 1번
레인에서 `npx vitest run -c vitest.pg.config.mts tests/pg/sensitive_columns_registry.test.ts` 를 돌려 실패(refund.token_qty)를 보고서에 적는다.

## §1 구현 (이 줄들만)
1. `db/migrations/0062_token_purchase.sql`
   - `:8` 주석의 `token_qty` → `refund_qty`
   - `:9` 열 정의 → `alter table app.refund add column if not exists refund_qty bigint check (refund_qty is null or refund_qty > 0);`
   - `:460` INSERT 열 목록의 `token_qty` → `refund_qty`
   - `:504` SELECT 열 목록의 `token_qty` → `refund_qty`
   - PL/pgSQL 지역 변수 `v_token_qty`(`:397`, `:455`, `:462`, `:495`, `:505`, `:545`)는 이름을 그대로 둔다(열이 아니다).
   - 그 밖의 줄 변경 금지.
2. `src/server/resources/domains/subscription_ai_portal_pay.ts:50` `hiddenColumns: ['token_qty'],` 줄 삭제(PGR70 재시도로 들어간 줄을 되돌리는 것).
3. `tests/pg/pgr70_token_refund.test.ts:75` 의 `ref.token_qty` → `ref.refund_qty`. 기대값 `'300'` 과 같은 줄의 다른 단언은 그대로.

## 금지 (쉬운 길 이름으로)
- `app.audit_redaction_registry` 에 refund.token_qty 를 넣는 새 마이그레이션.
- `pgr3_9_registry.test.ts`, `sensitive_columns_registry.test.ts` 수정(패턴·단언·skip).
- 0062 의 다른 줄, 다른 자원 정의 변경.

## 완료 조건
- 레인에서 `git grep -n token_qty -- db src tests apps` 결과가 0062 의 `v_token_qty` 6줄(`db/migrations/0062_token_purchase.sql:397`, `:455`, `:462`, `:495`, `:505`, `:545`)뿐.
- verify 전체 exit 0. 실패하면 고친 척하지 말고 실패 시험과 오류를 보고서에 적고 멈춘다.
- 보고서 `REPORT_PGR73-REFQTY.md`: §0 실패 증적, 바꾼 줄, 위 grep 결과, verify 결과.
- 커밋: owns 파일만 `git add` 후 `fix(billing): PGR73-REFQTY refund.token_qty 를 refund_qty 로 이름 변경` 으로 커밋. push 금지.
