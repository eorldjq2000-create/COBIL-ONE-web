import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { computeYearEnd } from '@/server/engines/withholding/calcYearEnd';
import { serializeBigInt } from '@/server/engines/withholding/dbHelpers';

const RunYearEndSchema = z.object({
  tax_year: z.coerce.number().int().min(2020).max(2035),
  employee_id: z.string().uuid().optional(),
  deductions: z.record(z.string(), z.object({
    dependents_count: z.number().int().min(0).optional(),
    children_8_20: z.number().int().min(0).optional(),
  })).optional(),
});

const B0 = BigInt(0);
const B10 = BigInt(10);

export const POST = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'year_end_settlement',
  requireMfa: true,
  schema: RunYearEndSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, branchId, input } = ctx;
    const { tax_year, employee_id, deductions = {} } = input;

    const lockRes = await client.query(
      `SELECT 1 FROM app.module_closing_lock
       WHERE company_id = $1 AND module_type = 'PAYROLL' AND lock_year_month = $2 AND is_locked = true`,
      [companyId, `${tax_year}-12-01`]
    );
    if (lockRes.rows.length > 0) {
      throw new HttpError(409, 'MODULE_CLOSED', '해당 연도는 마감되어 연말정산을 실행할 수 없습니다');
    }

    const existingRes = await client.query(
      `SELECT id, employee_id, status FROM app.year_end_settlement
       WHERE company_id = $1 AND tax_year = $2
         AND ($3::uuid IS NULL OR employee_id = $3)
       FOR UPDATE`,
      [companyId, tax_year, employee_id || null]
    );

    const existingMap = new Map<string, { id: string; status: string }>();
    for (const row of existingRes.rows) {
      if (row.status !== 'DRAFT') {
        throw new HttpError(409, 'ALREADY_FINALIZED', '이미 확정된 연말정산 결과가 존재하여 재실행할 수 없습니다');
      }
      existingMap.set(row.employee_id, { id: row.id, status: row.status });
    }

    const payrollRes = await client.query(
      `SELECT pr.id, pr.employee_id, pr.attribution_month, pr.gross_amount_krw,
              pr.taxable_total_krw, pr.non_taxable_total_krw, pr.deduction_amount_krw,
              pr.calculation_snapshot, e.name as employee_name
       FROM app.payroll_result pr
       JOIN app.payroll_run run ON run.id = pr.payroll_run_id AND run.company_id = pr.company_id
       JOIN app.employee e ON e.id = pr.employee_id AND e.company_id = pr.company_id
       WHERE pr.company_id = $1
         AND pr.attribution_month >= $2 AND pr.attribution_month <= $3
         AND run.status IN ('FINALIZED', 'PAID')
         AND ($4::uuid IS NULL OR pr.employee_id = $4)
         AND pr.cancelled_at IS NULL
         AND run.cancelled_at IS NULL
       ORDER BY pr.employee_id, pr.attribution_month
       FOR UPDATE OF pr`,
      [companyId, `${tax_year}-01-01`, `${tax_year}-12-31`, employee_id || null]
    );

    const empGroups = new Map<string, { employee_id: string; employee_name: string; rows: any[] }>();
    for (const row of payrollRes.rows) {
      let g = empGroups.get(row.employee_id);
      if (!g) {
        g = { employee_id: row.employee_id, employee_name: row.employee_name, rows: [] };
        empGroups.set(row.employee_id, g);
      }
      g.rows.push(row);
    }

    const writtenSettlements = [];

    for (const [empId, group] of empGroups.entries()) {
      let gross = B0;
      let taxablePay = B0;
      let nonTaxable = B0;
      let pension = B0;
      let health = B0;
      let ltc = B0;
      let employment = B0;
      let paidTax = B0;
      let localTaxPaid = B0;

      for (const row of group.rows) {
        gross += BigInt(row.gross_amount_krw);
        taxablePay += BigInt(row.taxable_total_krw);
        nonTaxable += BigInt(row.non_taxable_total_krw);

        const snap = row.calculation_snapshot || {};
        pension += BigInt(snap.pension ?? snap.national_pension ?? 0);
        health += BigInt(snap.health ?? snap.health_insurance ?? 0);
        ltc += BigInt(snap.ltc ?? snap.long_term_care ?? 0);
        employment += BigInt(snap.employment ?? snap.employment_insurance ?? 0);

        const inc = BigInt(snap.income_tax ?? snap.incomeTax ?? 0);
        const loc = BigInt(snap.local_tax ?? snap.localTax ?? Number((inc / B10 / B10) * B10));
        paidTax += inc;
        localTaxPaid += loc;
      }

      const empDeduction = deductions[empId] || { dependents_count: 1, children_8_20: 0 };
      const calcResult = computeYearEnd(
        {
          taxablePay,
          gross,
          nonTaxable,
          paidTax,
          localTaxPaid,
          pension,
          health,
          ltc,
          employment,
        },
        empDeduction
      );

      const inputSnap = {
        tax_year,
        employee_id: empId,
        months_count: group.rows.length,
        deduction_inputs: empDeduction,
      };
      const resultSnap = serializeBigInt(calcResult);

      const existing = existingMap.get(empId);
      let settlementId: string;

      if (existing) {
        settlementId = existing.id;
        await client.query(
          `UPDATE app.year_end_settlement
           SET input_snapshot = $1,
               result_snapshot = $2,
               settlement_amount_krw = $3,
               updated_at = clock_timestamp(),
               row_version = row_version + 1
           WHERE id = $4`,
          [
            JSON.stringify(inputSnap),
            JSON.stringify(resultSnap),
            calcResult.settlement.toString(),
            settlementId,
          ]
        );
      } else {
        const insRes = await client.query(
          `INSERT INTO app.year_end_settlement (
             id, company_id, branch_id, tax_year, employee_id,
             input_snapshot, result_snapshot, settlement_amount_krw, status
           ) VALUES (
             app.uuidv7(), $1, $2, $3, $4, $5, $6, $7, 'DRAFT'
           )
           RETURNING id`,
          [
            companyId,
            branchId,
            tax_year,
            empId,
            JSON.stringify(inputSnap),
            JSON.stringify(resultSnap),
            calcResult.settlement.toString(),
          ]
        );
        settlementId = insRes.rows[0].id;
      }

      writtenSettlements.push({
        id: settlementId,
        employee_id: empId,
        employee_name: group.employee_name,
        settlement_amount_krw: serializeBigInt(calcResult.settlement),
        result: resultSnap,
      });
    }

    return {
      success: true,
      tax_year,
      written_rows: writtenSettlements.length,
      settlements: writtenSettlements,
    };
  },
});
