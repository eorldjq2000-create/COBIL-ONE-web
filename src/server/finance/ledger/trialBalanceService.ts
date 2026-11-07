import type { PoolClient } from 'pg';
import type {
  TrialBalanceAccountRow,
  TrialBalanceQuery,
  TrialBalanceResponse,
  TrialBalanceTotals,
} from './types';

export async function fetchTrialBalance(
  client: PoolClient,
  companyId: string,
  query: TrialBalanceQuery
): Promise<TrialBalanceResponse> {
  const params: unknown[] = [companyId, query.from, query.to];
  let taxUnitFilter = '';
  if (query.tax_unit_id) {
    params.push(query.tax_unit_id);
    taxUnitFilter = `AND je.tax_unit_id = $${params.length}`;
  }

  const sql = `
    SELECT 
      a.id AS account_id,
      a.code,
      a.name,
      a.normal_side,
      COALESCE(SUM(CASE WHEN je.posting_date < $2 THEN jl.base_debit_amount ELSE 0 END), 0)::text AS opening_debit,
      COALESCE(SUM(CASE WHEN je.posting_date < $2 THEN jl.base_credit_amount ELSE 0 END), 0)::text AS opening_credit,
      COALESCE(SUM(CASE WHEN je.posting_date >= $2 AND je.posting_date <= $3 THEN jl.base_debit_amount ELSE 0 END), 0)::text AS period_debit,
      COALESCE(SUM(CASE WHEN je.posting_date >= $2 AND je.posting_date <= $3 THEN jl.base_credit_amount ELSE 0 END), 0)::text AS period_credit
    FROM app.journal_line jl
    JOIN app.journal_entry je ON je.id = jl.journal_entry_id
    JOIN app.account a ON a.id = jl.account_id
    WHERE je.company_id = $1
      AND je.status = 'POSTED'
      AND je.posting_date <= $3
      AND je.cancelled_at IS NULL
      AND jl.cancelled_at IS NULL
      AND a.cancelled_at IS NULL
      ${taxUnitFilter}
    GROUP BY a.id, a.code, a.name, a.normal_side
    ORDER BY a.code ASC
  `;

  const result = await client.query(sql, params);

  let sumOpDebit = BigInt(0);
  let sumOpCredit = BigInt(0);
  let sumPerDebit = BigInt(0);
  let sumPerCredit = BigInt(0);
  let sumClosDebit = BigInt(0);
  let sumClosCredit = BigInt(0);

  const rows: TrialBalanceAccountRow[] = result.rows.map((r) => {
    const opDeb = BigInt(r.opening_debit);
    const opCred = BigInt(r.opening_credit);
    const perDeb = BigInt(r.period_debit);
    const perCred = BigInt(r.period_credit);

    const totDeb = opDeb + perDeb;
    const totCred = opCred + perCred;

    let closingDebit = BigInt(0);
    let closingCredit = BigInt(0);

    if (r.normal_side === 'DEBIT') {
      closingDebit = totDeb - totCred;
      closingCredit = BigInt(0);
    } else {
      closingCredit = totCred - totDeb;
      closingDebit = BigInt(0);
    }

    sumOpDebit += opDeb;
    sumOpCredit += opCred;
    sumPerDebit += perDeb;
    sumPerCredit += perCred;
    sumClosDebit += closingDebit;
    sumClosCredit += closingCredit;

    return {
      account_id: r.account_id,
      code: r.code,
      name: r.name,
      normal_side: r.normal_side,
      opening_debit: opDeb.toString(),
      opening_credit: opCred.toString(),
      period_debit: perDeb.toString(),
      period_credit: perCred.toString(),
      closing_debit: closingDebit.toString(),
      closing_credit: closingCredit.toString(),
    };
  });

  const balanced = (sumOpDebit === sumOpCredit) &&
    (sumPerDebit === sumPerCredit) &&
    (sumClosDebit === sumClosCredit);

  const totals: TrialBalanceTotals = {
    opening_debit: sumOpDebit.toString(),
    opening_credit: sumOpCredit.toString(),
    period_debit: sumPerDebit.toString(),
    period_credit: sumPerCredit.toString(),
    closing_debit: sumClosDebit.toString(),
    closing_credit: sumClosCredit.toString(),
    balanced,
  };

  return {
    from: query.from,
    to: query.to,
    rows,
    totals,
    balanced,
  };
}
