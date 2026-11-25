import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError, formatErrorResponse } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { nextDocumentNo, DocumentType } from '@/server/db/documentNo';
import { calculateFiling } from '@/server/engines/withholding/calcFiling';
import { serializeBigInt } from '@/server/engines/withholding/dbHelpers';
import { assertContext, hrRoute } from '@/server/hr/w4/schema';

const RunFilingSchema = z.object({
  year_month: z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/, 'YYYY-MM 형식이어야 합니다'),
});

const B10 = BigInt(10);

const execute = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'withholding_filing',
  requireMfa: true,
  schema: RunFilingSchema,
  successStatus: 200,
  handler: async (ctx) => {
    assertContext(ctx);
    const { client, companyId, branchId, memberId, input } = ctx;
    const { year_month } = input;
    const periodDate = `${year_month}-01`;

    const wideRes = await client.query<{ ok: boolean }>(
      `SELECT exists (
         SELECT 1 FROM app.permission_grant
         WHERE company_id = $1 AND member_id = $2
           AND scope_type = 'COMPANY' AND cancelled_at IS NULL
           AND valid_from <= clock_timestamp()
           AND (valid_to IS NULL OR valid_to > clock_timestamp())
           AND (
             (action IN ('*', 'admin') AND resource_type = '*')
             OR (resource_type = 'withholding_filing' AND action IN ('*', 'admin', 'manage', 'approve'))
           )
       ) AS ok`,
      [companyId, memberId],
    );
    if (wideRes.rows[0]?.ok !== true) {
      throw new HttpError(403, 'COMPANY_WIDE_REQUIRED', '원천세 신고 집계는 전사(company_wide) 권한이 필요합니다');
    }

    if (branchId) {
      const branchRes = await client.query<{ id: string }>(
        `SELECT id FROM app.branch
         WHERE id = $1 AND company_id = $2 AND status = 'ACTIVE' AND cancelled_at IS NULL`,
        [branchId, companyId],
      );
      if (branchRes.rows.length === 0) {
        throw new HttpError(403, 'FORBIDDEN', '유효하지 않거나 비활성 지점입니다');
      }
    }

    const lockRes = await client.query(
      `SELECT 1 FROM app.module_closing_lock
       WHERE company_id = $1 AND module_type = 'PAYROLL' AND lock_year_month = $2 AND is_locked = true`,
      [companyId, periodDate],
    );
    if (lockRes.rows.length > 0) {
      throw new HttpError(409, 'MODULE_CLOSED', '해당 월은 마감되어 원천세 집계를 실행할 수 없습니다');
    }

    const existingRes = await client.query(
      `SELECT id, document_no, status FROM app.withholding_filing
       WHERE company_id = $1 AND period_month = $2 AND status <> 'DISCARDED'
       FOR UPDATE`,
      [companyId, periodDate],
    );
    if (existingRes.rows.length > 0 && existingRes.rows[0].status !== 'DRAFT') {
      throw new HttpError(409, 'ALREADY_FINALIZED', '이미 확정/신고된 원천세 신고서는 변경할 수 없습니다');
    }

    const payrollRes = await client.query(
      `SELECT pr.id, pr.employee_id, pr.gross_amount_krw, pr.deduction_amount_krw,
              pr.calculation_snapshot, e.status as emp_status, e.terminated_on
       FROM app.payroll_result pr
       JOIN app.payroll_run run ON run.id = pr.payroll_run_id AND run.company_id = pr.company_id
       JOIN app.employee e ON e.id = pr.employee_id AND e.company_id = pr.company_id
       WHERE pr.company_id = $1 AND pr.attribution_month = $2
         AND run.status IN ('FINALIZED', 'PAID')
         AND pr.cancelled_at IS NULL AND run.cancelled_at IS NULL
       FOR UPDATE OF pr`,
      [companyId, periodDate],
    );

    const sevRes = await client.query(
      `SELECT id, employee_id, severance_amount_krw, tax_amount_krw, payment_date
       FROM app.severance_pay
       WHERE company_id = $1 AND status IN ('APPROVED', 'PAID')
         AND payment_date >= $2::date AND payment_date < ($2::date + interval '1 month')
         AND cancelled_at IS NULL
       FOR UPDATE`,
      [companyId, periodDate],
    );

    const payrollItems = payrollRes.rows.map((row) => {
      const snap = row.calculation_snapshot || {};
      const inc = BigInt(snap.income_tax ?? snap.incomeTax ?? 0);
      const loc = BigInt(snap.local_tax ?? snap.localTax ?? Number((inc / B10 / B10) * B10));
      const isTerm = row.emp_status === 'TERMINATED';
      const termMonth = row.terminated_on ? String(row.terminated_on).slice(0, 7) : '';
      return {
        id: row.id, gross: BigInt(row.gross_amount_krw), incomeTax: inc, localTax: loc,
        taxType: snap.tax_type ?? snap.taxType ?? '',
        is_resigned: isTerm || termMonth === year_month,
        resigned_at: row.terminated_on ? String(row.terminated_on) : undefined,
      };
    });

    const sevItems = sevRes.rows.map((row) => {
      const inc = BigInt(row.tax_amount_krw ?? 0);
      return { id: row.id, gross: BigInt(row.severance_amount_krw), incomeTax: inc, localTax: (inc / B10 / B10) * B10 };
    });

    const calculated = calculateFiling(payrollItems, year_month, sevItems);
    const inputSnapshot = { year_month, payroll_count: payrollItems.length, severance_count: sevItems.length };
    const resultSnapshot = serializeBigInt(calculated);

    let filingId: string;
    let documentNo: string;

    if (existingRes.rows.length > 0) {
      filingId = existingRes.rows[0].id;
      documentNo = existingRes.rows[0].document_no;
      await client.query(
        `UPDATE app.withholding_filing
         SET input_snapshot = $1, result_snapshot = $2, total_paid_krw = $3,
             income_tax_krw = $4, local_tax_krw = $5, updated_at = clock_timestamp(), row_version = row_version + 1
         WHERE id = $6`,
        [JSON.stringify(inputSnapshot), JSON.stringify(resultSnapshot), calculated.total.total_paid.toString(),
          calculated.total.income_tax.toString(), calculated.total.local_tax.toString(), filingId],
      );
    } else {
      documentNo = await nextDocumentNo(client, 'WHT' as DocumentType, null, todayKst());
      const insRes = await client.query(
        `INSERT INTO app.withholding_filing (
           id, company_id, branch_id, document_no, period_month, input_snapshot, result_snapshot,
           total_paid_krw, income_tax_krw, local_tax_krw, status
         ) VALUES (app.uuidv7(), $1, $2, $3, $4, $5, $6, $7, $8, $9, 'DRAFT') RETURNING id`,
        [companyId, branchId ?? null, documentNo, periodDate, JSON.stringify(inputSnapshot),
          JSON.stringify(resultSnapshot), calculated.total.total_paid.toString(),
          calculated.total.income_tax.toString(), calculated.total.local_tax.toString()],
      );
      filingId = insRes.rows[0].id;
    }

    return {
      success: true, id: filingId, document_no: documentNo, branch_id: branchId ?? null,
      period_month: year_month, status: 'DRAFT', written_rows: 1,
      summary: resultSnapshot.total, rows: resultSnapshot.rows,
    };
  },
});

export const POST = hrRoute(async (req: Request) => {
  const company = req.headers.get('x-company-id')?.trim().toLowerCase() || '';
  const branch = req.headers.get('x-branch-id')?.trim().toLowerCase() || null;
  const rawKey = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
  let scopedReq = req;
  if (rawKey && company) {
    const headers = new Headers(req.headers);
    headers.set('idempotency-key', `${company}:${branch ?? 'company'}:${rawKey}`);
    const bodyText = await req.text();
    scopedReq = new Request(req.url, { method: req.method, headers, body: bodyText });
  }
  const response = await execute(scopedReq);
  if (!response.ok) return response;
  const body = await response.clone().json();
  if ((body?.branch_id ?? null) !== branch) {
    return formatErrorResponse(409, 'IDEMPOTENCY_SCOPE_CONFLICT', '다른 지점에서 사용한 요청 키입니다');
  }
  return response;
});
