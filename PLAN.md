---
intent: "PGR116-KPICANCEL: 재무 대시보드 KPI(src/server/finance/w4/statements.ts:89~110)의 쿼리 3개가 취소된 분개 줄을 빼지 않는다. 초안 분개를 줄 수를 줄여 다시 쓰면(write.ts:86 이 남는 줄에 cancelled_at 을 찍음) 그 분개를 확정한 뒤 KPI 현금·매출·지점 합계에 지워진 줄이 그대로 더해진다. 재무상태표(:43)·자금(treasury.ts:58)·시산표는 이미 빼고 있어 KPI 만 숫자가 다르다"
risk: high
base: 62d9ef87
bundle: "재무 KPI 쿼리 한 곳과 그 회귀 시험 — 같은 파일을 건드리는 진행 중 계약 없음, 함께 묶을 대기 소형 수정 없음"
owns:
  - src/server/finance/w4/statements.ts
  - tests/pg/pgr116_kpi_cancelled_lines.test.ts
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all). statements.ts 121줄, KPI 분기는 :89~110 의 cashRes·plRes·branchRes 세 쿼리. BALANCE_SHEET :43 와 treasury.ts:58 은 'je.cancelled_at IS NULL AND jl.cancelled_at IS NULL' 을 가진다. 취소 줄은 write.ts:86~88 replaceJournal 이 line_no 가 새 줄 수보다 큰 줄에 찍고, 확정 라우트 src/app/api/v2/journal-entries/[id]/confirm/route.ts(successStatus 200)로 POSTED 가 된다. 생성 POST 는 defineRoute.ts:154 기본 201, PATCH 200. KPI 소비처는 src/hooks/useFinanceDashboard.ts:59 하나. 기존 시험 tests/pg/w4_f_tax_assets.test.ts:159 는 KPI 200 만 본다(수정 없이 통과해야 함). 시험 계정: 현금 cashId 코드 '101'(pgr7_ledger_env.ts:86), 매출 revId(seed)"
tests_checked:
  - "tests/pg/w4_f_tax_assets.test.ts(KPI 200 포함)는 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr116_kpi_cancelled_lines.test.ts tests/pg/w4_f_tax_assets.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs
attempt: 1
open:
  - none
---

# PGR116-KPICANCEL — KPI 에서 취소된 분개 줄 빼기

이 계약의 커밋 명령: `git commit -m "PGR116-KPICANCEL: 재무 KPI 쿼리 3개에 취소 분개·줄·계정 제외 조건 추가(재작성으로 지워진 줄이 확정 뒤 KPI 에 더해지던 문제)"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저 — tests/pg/pgr116_kpi_cancelled_lines.test.ts (새 파일)
```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../src/app/api/v2/journal-entries/route';
import { PATCH } from '../../src/app/api/v2/journal-entries/[id]/route';
import { POST as confirm } from '../../src/app/api/v2/journal-entries/[id]/confirm/route';
import { GET as statementsGet } from '../../src/app/api/v2/finance/statements/route';
import { createFinanceEnv, destroyFinanceEnv, request, type FinanceEnv } from './fixtures/w4_f_env';

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const KPI = 'finance/statements?type=KPI&from=2026-01-01&to=2026-12-31';

async function kpi(env: FinanceEnv) {
  const res = await statementsGet(request(env, 'GET', KPI));
  expect(res.status).toBe(200);
  const body = await res.json();
  const debit = body.branch_kpi.reduce((s: bigint, r: { debit: string }) => s + BigInt(r.debit), BigInt(0));
  const credit = body.branch_kpi.reduce((s: bigint, r: { credit: string }) => s + BigInt(r.credit), BigInt(0));
  return { cash: BigInt(body.cash_kpi.balance), revenue: BigInt(body.pl_kpi.revenue), debit, credit };
}

function lines(env: FinanceEnv, kept: string, dropped?: string) {
  const base = [
    { account_id: env.accounts.cashId, base_debit_amount: kept, base_credit_amount: '0' },
    { account_id: env.accounts.revId, base_debit_amount: '0', base_credit_amount: kept },
  ];
  if (!dropped) return base;
  return [...base,
    { account_id: env.accounts.cashId, base_debit_amount: dropped, base_credit_amount: '0' },
    { account_id: env.accounts.revId, base_debit_amount: '0', base_credit_amount: dropped }];
}

describe('KPI 는 재작성으로 취소된 분개 줄을 세지 않는다 (PGR116)', () => {
  let env: FinanceEnv;
  beforeAll(async () => { env = await createFinanceEnv(); });
  afterAll(async () => { await destroyFinanceEnv(env); });

  it('4줄 초안을 2줄로 다시 쓰고 확정하면 KPI 는 남은 2줄만 더한다', async () => {
    const before = await kpi(env);
    const header = { posting_date: '2026-11-10', description: 'PGR116 재작성' };
    const created = await POST(request(env, 'POST', 'journal-entries', { header, lines: lines(env, '300', '700') }));
    expect(created.status).toBe(201);
    const entry = await created.json();
    const patched = await PATCH(request(env, 'PATCH', `journal-entries/${entry.id}`,
      { header, lines: lines(env, '300'), row_version: entry.row_version }), params(entry.id));
    expect(patched.status).toBe(200);
    const replaced = await patched.json();
    const cancelled = await env.admin.query(`SELECT count(*)::int AS n FROM app.journal_line
      WHERE company_id=$1 AND journal_entry_id=$2 AND cancelled_at IS NOT NULL`, [env.seed.companyAId, entry.id]);
    expect(cancelled.rows[0].n).toBe(2);
    const confirmed = await confirm(request(env, 'POST', `journal-entries/${entry.id}/confirm`,
      { row_version: replaced.row_version }), params(entry.id));
    expect(confirmed.status).toBe(200);

    const after = await kpi(env);
    expect(after.cash - before.cash).toBe(BigInt(300));
    expect(after.revenue - before.revenue).toBe(BigInt(300));
    expect(after.debit - before.debit).toBe(BigInt(300));
    expect(after.credit - before.credit).toBe(BigInt(300));
  });
});
```
- §2 전에 이 시험 하나를 돌려 `after.cash - before.cash` 단언이 1000 으로 실패하는 것을 확인하고 REPORT.md 에 그 실패 줄을 적는다.
- 생성·수정·확정 단계(201·200·200, 취소 줄 2)에서 먼저 실패하면 §2 로 가지 말고 그 실패 출력을 REPORT.md 에 적고 멈춘다. 단언 숫자를 바꾸지 마라.

### §2 src/server/finance/w4/statements.ts — KPI 세 쿼리에 조건 추가

2-1. cashRes(지금 :94 줄) `WHERE je.company_id=$1 AND je.status='POSTED' AND je.posting_date<=$2 AND a.code LIKE '10%'` 를 아래 두 줄로 바꾼다(매개변수 배열 `[ctx.companyId, query.to]` 그대로).
```
      WHERE je.company_id=$1 AND je.status='POSTED' AND je.posting_date<=$2 AND a.code LIKE '10%'
        AND je.cancelled_at IS NULL AND jl.cancelled_at IS NULL AND a.cancelled_at IS NULL`, [ctx.companyId, query.to]);
```
2-2. plRes(지금 :100 줄) `WHERE je.company_id=$1 AND je.status='POSTED' AND je.posting_date>=$2 AND je.posting_date<=$3` 바로 뒤, 같은 템플릿 문자열 안 다음 줄에 `        AND je.cancelled_at IS NULL AND jl.cancelled_at IS NULL AND a.cancelled_at IS NULL` 를 넣는다(매개변수 배열 `[ctx.companyId, query.from, query.to]` 그대로).
2-3. branchRes(지금 :106 줄) `WHERE je.company_id=$1 AND je.status='POSTED' AND je.posting_date>=$2 AND je.posting_date<=$3` 바로 다음 줄에 `        AND je.cancelled_at IS NULL AND jl.cancelled_at IS NULL` 를 넣는다(이 쿼리는 account 를 JOIN 하지 않으니 a. 조건은 넣지 않는다). `GROUP BY b.id, b.code, b.name` 줄은 그대로.

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
`git add src/server/finance/w4/statements.ts tests/pg/pgr116_kpi_cancelled_lines.test.ts`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 §1 의 실패 줄, verify 출력 마지막 20줄, 두 시험 파일의 통과 수를 적는다.

## 허용
- 새 시험 파일 작성, §2 의 세 곳 조건 추가, REPORT.md 작성.

## 금지
- statements.ts 의 TRIAL_BALANCE·BALANCE_SHEET·INCOME_STATEMENT·COMPARISON 분기(:1~88, :114~121) 수정 금지. KPI 반환 모양(cash_kpi·pl_kpi·branch_kpi 키, :108~112) 변경 금지.
- src/server/finance/w4/write.ts:86 의 줄 취소 방식, src/server/finance/w4/treasury.ts:58 수정 금지(이미 맞다).
- tests/pg/w4_f_tax_assets.test.ts:159 수정 금지. 기존 단언 삭제·완화·skip 금지. §1 의 단언(201·200·2·200·KPI 차이 4개)을 바꾸거나 지우지 마라.
- 시험이 계속 실패하면 쿼리를 다른 방식(하위 쿼리·뷰 등)으로 갈아엎지 말고 실패 시험 이름과 출력을 보고서에 적고 멈춘다.
- --no-verify 금지. owns 밖 파일 수정 금지.
