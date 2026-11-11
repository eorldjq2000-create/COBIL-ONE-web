---
intent: "PGR61-FIX — 통합 레인 a352b0c1 의 하네스 실패 2건과 검수 결함 2건을 묶어 고친다(bundle: PGR58·59·60 검수 보정 묶음). ① pgr59FinanceHooks.test.ts 가 기본 vitest 설정(node)에서 document 없음으로 7개 실패 ② 0055 platform_setting.updated_by 외래키 인덱스 누락으로 tests/pg/fk_index.test.ts 실패 ③ PGR58 summary.ts 가 계약 §7(JOIN + POSTED 만)을 어기고 '거래처 전표 0건이면 전표 없는 미결도 합산' 예외를 넣음 ④ PGR59 setMonthLock 이 취소된 잠금 행을 되살리지 않아 잠가도 잠기지 않은 것으로 보임."
risk: medium
attempt: 1
owns:
  - src/hooks/v2/pgr59FinanceHooks.test.ts
  - db/migrations/0055_platform_setting.sql
  - src/server/portal/w4/summary.ts
  - tests/pg/fixtures/portal_posted_lines.ts
  - tests/pg/pgr50_portal_bundle.test.ts
  - tests/pg/w4_u_summary_delivery.test.ts
  - src/server/finance/w4/monthLock.ts
  - tests/pg/pgr61_month_lock_cancelled.test.ts
  - REPORT_PGR61-FIX.md
owns_source: "클로드가 a352b0c1 에서 재현·확인: 노트북 remote-verify 로그 A:/lanes/_rv/my-db-a352b0c1-20261112_0057.log(coverage 단계 pgr59FinanceHooks 7개 document is not defined), 메인 PC 전체 PG A:/lanes/_rv/pgr35_a352_pgfull.log(fk_index 1건). 기존 수정 6개 + 새 파일 3개(공용 픽스처, 월 마감 시험, 보고서)."
tests_checked: "요약 잔액을 단언하는 시험 전부(grep receivable_balance tests/): tests/pg/pgr50_portal_bundle.test.ts:177, tests/pg/w4_u_summary_delivery.test.ts:119, tests/pg/pgr55_portal_summary_posted.test.ts, tests/pg/pgr58_portal_admin_guard.test.ts(O1). 앞의 둘은 전표 줄 없는 open_item 픽스처라 §3 후 깨진다 → 픽스처만 고친다(기대값 130000 유지). 월 마감: tests/pg/pgr59_month_lock.test.ts(192줄이라 새 시험은 새 파일). 외래키: tests/pg/fk_index.test.ts."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/fk_index.test.ts tests/pg/pgr50_portal_bundle.test.ts tests/pg/w4_u_summary_delivery.test.ts tests/pg/pgr55_portal_summary_posted.test.ts tests/pg/pgr58_portal_admin_guard.test.ts tests/pg/pgr47_portal_ledger_statement.test.ts tests/pg/pgr48_portal_ledger_boundary.test.ts tests/pg/pgr59_month_lock.test.ts tests/pg/pgr61_month_lock_cancelled.test.ts tests/pg/pgr60_platform_setting.test.ts && npx vitest run src/hooks/v2/pgr59FinanceHooks.test.ts src/hooks/__tests__/fu2OpenItemAging.test.ts && npx vitest run -c vitest.ui.config.mts src/hooks/v2/pgr59FinanceHooks.test.ts && node scripts/harness/line-guard.mjs && npm run lint
open:
  - none
---

# PGR61-FIX 검수 보정 묶음 (하네스 실패 2 + 결함 2)

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- `vitest.config.mts:9-10` 기본 설정은 `environment: 'node'`, `include: ['src/**/*.test.ts', ...]` → `src/hooks/v2/pgr59FinanceHooks.test.ts` 를 node 로 돌려 `document is not defined`. 같은 폴더 이웃 `src/hooks/__tests__/fu2OpenItemAging.test.ts:1` 은 `// @vitest-environment jsdom` 줄로 해결돼 있다. `--environment jsdom` 으로 두 파일을 돌리면 9개 전부 PASS(클로드 실측) — 시험 내용은 맞다.
- `db/migrations/0055_platform_setting.sql:7` `updated_by uuid REFERENCES app.platform_operator(id)` 에 인덱스가 없다. `tests/pg/fk_index.test.ts:65` 는 선두 열이 인덱스로 덮이지 않은 외래키 0개를 요구한다. 0055 는 아직 어느 운영 DB 에도 적용되지 않았다(브랜치 미병합) → 0055 파일 안에 추가한다.
- `src/server/portal/w4/summary.ts:36-37` 이 `LEFT JOIN app.journal_line jl ...`, `LEFT JOIN app.journal_entry je ...`, `:49-56` 이 `AND ( je.status = 'POSTED' OR (je.id IS NULL AND (SELECT COUNT(*) ... je_sub ... jl_sub ...) = 0) )`. 원장 명세 `src/server/portal/w4/ledger.ts:68` 은 내부 JOIN + `je.status = 'POSTED'`.
- 픽스처 `tests/pg/pgr50_portal_bundle.test.ts:79-83`(oi id 5개), `:84-95`(open_item 5행 INSERT, journal_line_id 자리에 `crypto.randomUUID()` = 존재하지 않는 줄: `:92` 끝 1개, `:94` 4개). 파일은 지금 **정확히 200줄**이다(line-guard 200줄 초과 금지).
- 픽스처 `tests/pg/w4_u_summary_delivery.test.ts:71-74`(oi id 4개), `:75-82` INSERT, `:81` 의 params 배열에 `crypto.randomUUID()` 4개(4번째, 10·11·12번째)가 journal_line_id 자리. 둘 다 `SET session_replication_role = 'replica'`(pgr50 `:78`, w4_u `:70`) 블록 안이다.
- 전표 넣기 본보기 `tests/pg/pgr55_portal_summary_posted.test.ts:28-46`(journal_entry: id, company_id, document_no, posting_date, description, status, idempotency_key / journal_line: id, company_id, journal_entry_id, line_no, account_id, party_id, base_debit_amount, base_credit_amount).
- `src/server/finance/w4/monthLock.ts:57-62` `ON CONFLICT (company_id, module_type, lock_year_month) DO UPDATE SET ... updated_by = $2` 에 `cancelled_at` 이 없다. `getMonthLock`(`:26-29`)은 `cancelled_at IS NULL` 만 읽는다 → 취소된 행이 있는 달은 POST 후에도 locked:false. 표 정의 `db/migrations/0001_init.sql:1437-1446`(unique(company_id, module_type, lock_year_month), 공통 열 cancelled_at `:132`). 시험 셋업 본보기 `tests/pg/pgr59_month_lock.test.ts:1-40`(initTestDb('pgr59'), permission_grant read·approve 넣기, makeReq, createTestToken aal2).

## §0 할 일 1번: 실패하는 시험부터
`tests/pg/pgr61_month_lock_cancelled.test.ts`(새 파일, 120줄 이하)를 먼저 쓰고 §4 전에 C1 이 실패하는지 확인한다. 셋업은 `tests/pg/pgr59_month_lock.test.ts:1-40` 을 그대로 옮긴다(initTestDb 접두어만 'pgr61').

| 이름 | 준비 | 기대 |
|---|---|---|
| C1 취소된 잠금 행 되살리기 | seeder(adminConfig 클라이언트)로 `INSERT INTO app.module_closing_lock (company_id, created_by, module_type, lock_year_month, is_locked, locked_by, cancelled_at) VALUES (companyAId, memberAId, 'ACCOUNTING', '2026-09-01', true, memberAId, clock_timestamp())` 후 memberA aal2 POST /api/v2/finance/month-locks `{month:'2026-09', locked:true}` | status 200, body.locked === true; 이어서 GET ?month=2026-09 → body.locked === true; seeder 로 `SELECT count(*) FROM app.module_closing_lock WHERE company_id=$1 AND lock_year_month='2026-09' AND cancelled_at IS NULL` === 1 |
| C2 취소 행 없는 달은 그대로 | POST `{month:'2026-08', locked:true}` 후 POST `{month:'2026-08', locked:false}` | 두 번째 응답 locked === false, GET 2026-08 locked === false |

C1 은 지금 코드에서 body.locked === false 로 실패해야 한다. 실패를 보고서에 적는다.

## §1 jsdom 환경 줄
`src/hooks/v2/pgr59FinanceHooks.test.ts` 1번째 줄 **앞에** `// @vitest-environment jsdom` 한 줄을 넣는다. 그 외 줄은 바꾸지 마라.

## §2 외래키 인덱스
`db/migrations/0055_platform_setting.sql` 의 `REVOKE ALL ON app.platform_setting FROM PUBLIC;` 줄 바로 다음에 한 줄 추가:
`CREATE INDEX IF NOT EXISTS platform_setting_updated_by_idx ON app.platform_setting (updated_by);`

## §3 요약 잔액 = 원장 명세와 같은 조건 (PGR58 §7 원래 지시)
`src/server/portal/w4/summary.ts`:
- `:36` `LEFT JOIN app.journal_line jl` → `JOIN app.journal_line jl`, `:37` `LEFT JOIN app.journal_entry je` → `JOIN app.journal_entry je`.
- `:49-56` 의 `AND ( je.status = 'POSTED' OR (je.id IS NULL AND (...) = 0) )` 블록 전체를 한 줄 `          AND je.status = 'POSTED'` 로 바꾼다. `je_sub`·`jl_sub` 하위 질의는 남기지 마라.
- 다른 줄(alloc LEFT JOIN 등)은 바꾸지 마라.

## §3-1 공용 픽스처 (새 파일 `tests/pg/fixtures/portal_posted_lines.ts`)
```ts
import crypto from 'node:crypto';
import type { Client } from 'pg';

// 포털 요약 시험용: POSTED 전표 1건 + 거래처별 전표 줄. 입력 순서대로 줄 id 반환
export async function insertPostedLines(
  client: Client, companyId: string, accountId: string, partyIds: string[]
): Promise<string[]> {
  const jeId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.journal_entry (id, company_id, document_no, posting_date, description, status, idempotency_key)
     VALUES ($1, $2, $3, CURRENT_DATE, 'portal summary fixture', 'POSTED', $4)`,
    [jeId, companyId, `JE-FX-${jeId.slice(0, 8)}`, `idem-je-${jeId}`]
  );
  const ids = partyIds.map(() => crypto.randomUUID());
  for (let i = 0; i < ids.length; i++) {
    await client.query(
      `INSERT INTO app.journal_line (id, company_id, journal_entry_id, line_no, account_id, party_id, base_debit_amount, base_credit_amount)
       VALUES ($1, $2, $3, $4, $5, $6, 1, 0)`,
      [ids[i], companyId, jeId, i + 1, accountId, partyIds[i]]
    );
  }
  return ids;
}
```

## §3-2 픽스처 두 곳 (기대값은 바꾸지 마라 — 둘 다 130000 유지)
`tests/pg/pgr50_portal_bundle.test.ts` (끝나고 200줄 이하여야 한다):
- import 블록 끝(`:7` 다음)에 `import { insertPostedLines } from './fixtures/portal_posted_lines';`
- `:79-83` 의 `const oiOpen = ...` ~ `const oiAp = ...` 5줄을 다음 2줄로 바꾼다:
  `    const [oiOpen, oiPartial, oiSettled, oiOther, oiAp] = Array.from({ length: 5 }, () => crypto.randomUUID());`
  `    const [jlOpen, jlPartial, jlSettled, jlOther, jlAp] = await insertPostedLines(client, env.seed.companyAId, env.seed.arAccountId, [env.seed.partyId, env.seed.partyId, env.seed.partyId, otherPartyId, env.seed.partyId]);`
- params 배열에서 `:92` 끝의 `crypto.randomUUID(),` → `jlOpen,`, `:94` 의 `env.seed.arAccountId, crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()` → `env.seed.arAccountId, jlPartial, jlSettled, jlOther, jlAp`.

`tests/pg/w4_u_summary_delivery.test.ts`:
- import 블록 끝에 같은 import 한 줄.
- `:74`(`const oiOther = ...`) 다음 줄에:
  `    const [jlOpen, jlPartial, jlSettled, jlOther] = await insertPostedLines(client, env.seed.companyAId, env.seed.arAccountId, [env.seed.partyId, env.seed.partyId, env.seed.partyId, otherPartyId]);`
- `:81` params 배열의 4번째 `crypto.randomUUID()` → `jlOpen`, 10·11·12번째 `crypto.randomUUID()` 세 개 → `jlPartial, jlSettled, jlOther`(순서 그대로).

## §4 월 마감 취소 행 되살리기
`src/server/finance/w4/monthLock.ts` `:62` `updated_by = $2` 를 `updated_by = $2,` 로 바꾸고 바로 다음 줄에 `       cancelled_at = NULL` 을 넣는다(템플릿 문자열 닫는 백틱은 이 줄 뒤에). 다른 줄은 바꾸지 마라.

## 금지 (쉬운 길)
- 기대값 130000·`toHaveLength(0)` 등 **단언을 바꾸거나 지우거나 skip 하지 마라.** `tests/pg/fk_index.test.ts`·`vitest.config.mts`·`scripts/harness/**` 수정 금지.
- summary.ts 에 `je.id IS NULL` 을 남기는 어떤 변형도 금지. 픽스처를 고치는 대신 요약 조건을 느슨하게 하지 마라.
- pgr50 을 200줄 넘기지 마라. 줄 수를 맞추려고 다른 시험 줄·단언을 지우지 마라(위 §3-2 의 압축만 허용).
- 새 마이그레이션 파일(0056 등) 만들지 마라.

## 완료
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다. `REPORT_PGR61-FIX.md`: 바뀐 파일과 줄 수, §0 구현 전 C1 실패 출력, verify 단계별 결과(파일별 통과 수), pgr50 최종 줄 수, 남은 막음 표(없으면 '없음'). 그다음 owns 파일과 PLAN.md 만 `git add` 하고 `git commit -m "PGR61-FIX: 검수 보정 묶음(jsdom 줄, FK 인덱스, 요약 POSTED 조인, 월 마감 취소 행)"`. 커밋 전 금지 재확인: `tests/pg/fk_index.test.ts:65` 단언 수정 금지, `tests/pg/pgr50_portal_bundle.test.ts:177`·`tests/pg/w4_u_summary_delivery.test.ts:119` 기대값 130000 변경 금지, owns 밖 커밋 금지.
