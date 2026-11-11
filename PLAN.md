---
intent: "PGR51-FIX — 통합 PG 전체 실행(pgr35-all d55d6181)에서 B-S1 의 0048 때문에 실패한 시험 2개를 고친다. ① payment_webhook_route.target_company_id 외래키에 인덱스가 없다 ② payment.quote_snapshot(jsonb) 이 개인정보 패턴에 걸리는데 payments 리소스 hiddenColumns 에 없다."
risk: low
bundle: "W4 통합 실패 보정 2건(인덱스 1줄 마이그레이션 + hiddenColumns 1줄)을 한 계약으로 묶는다. 둘 다 같은 B-S1 병합에서 나온 통합 실패라 따로 보낼 이유가 없다."
owns:
  - db/migrations/0050_payment_webhook_route_idx.sql
  - src/server/resources/domains/subscription_ai_portal_pay.ts
  - REPORT_PGR51_FIX.md
owns_source: "새 파일 2개(0050 마이그레이션·보고서)는 이 계약이 만든다. 기존 파일 수정은 subscription_ai_portal_pay.ts 의 payments 리소스에 hiddenColumns 한 줄 추가뿐."
tests_checked: "실패 시험은 tests/pg/fk_index.test.ts:65 와 tests/pg/pgr3_9_registry.test.ts:332 이며 둘 다 수정하지 않고 verify 에 넣었다. payments 리소스를 참조하는 tests/pg/pgr3_9_sec29_readonly.test.ts, 결제 시험 tests/pg/w4_bs1_payment.test.ts·tests/pg/w4_bs1_webhook.test.ts 도 verify 에 있다. 결제 코드(src/server/billing/payments/confirm.ts:19, prepare.ts:66)는 quote_snapshot 을 SQL 로 직접 읽으므로 리소스 hiddenColumns 영향이 없다."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/fk_index.test.ts tests/pg/pgr3_9_registry.test.ts tests/pg/pgr3_9_sec29_readonly.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR51-FIX 통합 PG 실패 2건 보정

## 확정 사실 (조사 끝 — 다시 조사하지 말 것)
- `db/migrations/0048_payment_portone.sql` 가 `app.payment_webhook_route` 를 만들고 `target_company_id uuid not null references app.company(id)` 를 둔다. 기본키는 `(provider, provider_payment_id)` 라서 target_company_id 를 선두로 하는 인덱스가 없다 → `tests/pg/fk_index.test.ts:65` 가 누락 1건으로 실패.
- 같은 0048 이 `app.payment` 에 `quote_snapshot jsonb` 열을 추가한다. `tests/pg/pgr3_9_registry.test.ts:36~37` 의 JSON 개인정보 패턴 `/(raw|payload|pii|personal|snapshot)/i` 에 걸리는데 `src/server/resources/domains/subscription_ai_portal_pay.ts` 의 payments 리소스(8줄 `name: 'payments'`)에 hiddenColumns 가 없다 → `tests/pg/pgr3_9_registry.test.ts:332` 가 미보호 1건으로 실패.
- 마지막 마이그레이션은 `0049_access_log_download.sql`. 새 파일 이름은 `0050_payment_webhook_route_idx.sql`.

## §0 실패 확인 먼저 (할 일 1번)
- `npx vitest run -c vitest.pg.config.mts tests/pg/fk_index.test.ts tests/pg/pgr3_9_registry.test.ts` 를 돌려 두 시험이 각각 1건으로 실패하는 것을 확인하고 보고서에 적는다.

## §1 `db/migrations/0050_payment_webhook_route_idx.sql` (새 파일) — 내용은 정확히 이 한 줄
```sql
create index if not exists payment_webhook_route_target_company_id_idx on app.payment_webhook_route (target_company_id);
```

## §2 `src/server/resources/domains/subscription_ai_portal_pay.ts` — payments 리소스에 한 줄 추가
- payments 리소스 객체의 `readOnly: true,`(11줄) 바로 다음 줄에 `hiddenColumns: ['quote_snapshot'],` 를 넣는다. 다른 리소스·다른 줄은 건드리지 않는다.

## §3 완료 보고 — `REPORT_PGR51_FIX.md`
- 바꾼 파일:줄, §0 의 처음 실패 출력, verify 명령 출력 마지막 20줄.

## §4 금지 (이름으로)
- `tests/pg/fk_index.test.ts`, `tests/pg/pgr3_9_registry.test.ts` 수정 금지(패턴·기대값·skip 전부).
- `db/migrations/0048_payment_portone.sql` 수정 금지 — 인덱스는 새 0050 파일로만.
- quote_snapshot 열 이름 변경·삭제 금지, listColumns 에 quote_snapshot 추가 금지.
- src/server/billing/payments/ 아래 파일 수정 금지.
- 새 eslint 경고 추가 금지(경고 래칫 220). 커밋·push 금지.
- 손대지 말 줄: db/migrations/0048_payment_portone.sql:1 이하 전체, tests/pg/pgr3_9_registry.test.ts:35 이하 패턴 정의.
