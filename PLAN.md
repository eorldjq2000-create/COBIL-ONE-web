---
intent: "PGR51B — PGR51-FIX 가 payments 리소스 hiddenColumns 에 quote_snapshot 을 넣은 뒤, 통합 PG 전체(pgr35-all 4f69ff22)에서 tests/pg/sensitive_columns_registry.test.ts:107 이 'DB 등록부에 payment.quote_snapshot 가 등록되어 있어야 합니다' 로 실패한다. DB 등록부(app.audit_redaction_registry)에 그 열을 등록하는 마이그레이션 1줄을 추가한다."
risk: low
bundle: "PGR51-FIX 의 후속 보정 1줄. 같은 통합 실패 사슬이라 단독으로 보낸다(다른 진행 중 계약 없음, 대기열 비어 있음)."
attempt: 1
prior_failure:
  - "PGR51-FIX 는 hiddenColumns 만 추가하고 DB 등록부 동기화 시험(sensitive_columns_registry)을 verify 에 넣지 않아 통합에서 새 실패 1건이 났다."
owns:
  - db/migrations/0051_payment_quote_snapshot_redaction.sql
  - REPORT_PGR51B.md
owns_source: "새 파일 2개만 만든다. 기존 파일 수정 없음."
tests_checked: "실패 시험 tests/pg/sensitive_columns_registry.test.ts:107 은 수정하지 않고 verify 에 넣었다. 등록부를 쓰는 다른 시험 tests/pg/w5_export_company.test.ts(등록부 권한·헬퍼 함수), PGR51-FIX 의 tests/pg/pgr3_9_registry.test.ts·tests/pg/fk_index.test.ts 도 verify 에 있다."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/sensitive_columns_registry.test.ts tests/pg/w5_export_company.test.ts tests/pg/pgr3_9_registry.test.ts tests/pg/fk_index.test.ts tests/pg/w4_bs1_payment.test.ts && node scripts/harness/line-guard.mjs && npm run lint
open:
  - none
---

# PGR51B 민감 열 등록부에 payment.quote_snapshot 등록

## 확정 사실 (조사 끝 — 다시 조사하지 말 것)
- `tests/pg/sensitive_columns_registry.test.ts:86~108` 은 모든 ResourceDef 의 `table.hiddenColumns` 쌍이 `app.audit_redaction_registry` 에 있어야 한다고 단언한다.
- PGR51-FIX 가 `src/server/resources/domains/subscription_ai_portal_pay.ts` payments 리소스(table `payment`)에 `hiddenColumns: ['quote_snapshot']` 를 넣었고, 등록부에는 아직 없다.
- 등록 방식의 선례: `db/migrations/0034_w4_foundation.sql:16`, `db/migrations/0039_approval_comment_redaction.sql:2` 가 `select app.register_audit_redaction_column('<표>','<열>');` 한 줄로 등록한다. 함수 정의는 `db/migrations/0033_audit_redaction_registry.sql:18~24`(on conflict do nothing).
- 마지막 마이그레이션은 `0050_payment_webhook_route_idx.sql`. 새 파일 이름은 `0051_payment_quote_snapshot_redaction.sql`.

## §0 실패 확인 먼저 (할 일 1번)
- `npx vitest run -c vitest.pg.config.mts tests/pg/sensitive_columns_registry.test.ts` 를 돌려 '2. 모든 ResourceDef의 hiddenColumns ...' 가 `payment.quote_snapshot` 메시지로 실패하는 것을 확인하고 보고서에 적는다.

## §1 `db/migrations/0051_payment_quote_snapshot_redaction.sql` (새 파일, BOM 없음) — 내용은 정확히 이 한 줄
```sql
select app.register_audit_redaction_column('payment','quote_snapshot');
```

## §2 완료 보고 — `REPORT_PGR51B.md`
- 만든 파일, §0 의 처음 실패 출력, verify 명령 출력 마지막 20줄.

## §3 금지 (이름으로)
- `tests/pg/sensitive_columns_registry.test.ts` 수정 금지(단언·메시지·skip 전부).
- `db/migrations/0033_audit_redaction_registry.sql`, `db/migrations/0048_payment_portone.sql`, `db/migrations/0050_payment_webhook_route_idx.sql` 수정 금지 — 등록은 새 0051 파일로만.
- `src/server/resources/domains/subscription_ai_portal_pay.ts` 수정 금지(hiddenColumns 에서 quote_snapshot 을 빼는 것으로 통과시키기 금지).
- audit_redaction_registry 에 insert 문을 직접 쓰지 말고 헬퍼 함수만 쓴다.
- 커밋·push 금지. 새 eslint 경고 추가 금지(래칫 220).
- 손대지 말 줄: tests/pg/sensitive_columns_registry.test.ts:86 이하 전체.
