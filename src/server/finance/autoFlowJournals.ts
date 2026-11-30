import type { PoolClient } from 'pg';
import { createAutoJournal, findAccountsByCode, resolveActorMemberId } from './w4/autoJournal';
import { postStockMovement } from '../inventory/posting';
import { todayKst } from '../time/kstDate';
import type { JournalLine } from './w4/schema';

export interface AutoJournalResult {
  id: string;
  document_no: string;
  status: string;
  total_amount: number;
}

function jLine(accountId: string, debit: number, credit: number, partyId?: string | null): JournalLine {
  return {
    account_id: accountId,
    ...(partyId ? { party_id: partyId } : {}),
    base_debit_amount: String(debit),
    base_credit_amount: String(credit),
  };
}

export async function tryCreatePurchaseReceiptJournal(params: {
  client: PoolClient; companyId: string; branchId?: string | null; memberId?: string | null;
  receiptId: string; receiptDocNo: string; supplierId: string;
  supplyAmount: number; taxAmount: number; postingDate: string; idempotencyKey?: string | null;
}): Promise<AutoJournalResult | null> {
  const { client, companyId, branchId, supplyAmount, taxAmount, postingDate } = params;
  const total = supplyAmount + taxAmount;
  if (supplyAmount <= 0 || total <= 0) return null;
  const actorId = await resolveActorMemberId(client, params.memberId);
  if (!actorId) return null;
  const acc = await findAccountsByCode(client, companyId, ['146', '135', '251'], postingDate, branchId);
  const invAcc = acc.get('146'), apAcc = acc.get('251'), vatAcc = taxAmount > 0 ? acc.get('135') : null;
  if (!invAcc || !apAcc || (taxAmount > 0 && !vatAcc)) return null;
  const lines: JournalLine[] = [jLine(invAcc, supplyAmount, 0, params.supplierId)];
  if (taxAmount > 0 && vatAcc) lines.push(jLine(vatAcc, taxAmount, 0, params.supplierId));
  lines.push(jLine(apAcc, 0, total, params.supplierId));
  const entry = await createAutoJournal(
    { client, companyId, branchId, memberId: actorId, idempotencyKey: params.idempotencyKey },
    { header: { posting_date: postingDate, description: `매입전표 (입고: ${params.receiptDocNo})` }, lines },
    { type: 'GOODS_RECEIPT', id: params.receiptId, key: `receipt:${params.receiptId}:journal` },
  );
  return { id: entry.id, document_no: entry.document_no, status: entry.status, total_amount: total };
}

export async function tryCreatePayrollJournal(params: {
  client: PoolClient; companyId: string; branchId?: string | null; memberId: string;
  runId: string; phase: 'finalize' | 'pay';
  gross: number; deduction: number; net: number; postingDate: string; idempotencyKey?: string | null;
}): Promise<AutoJournalResult | null> {
  const { client, companyId, branchId, phase, gross, deduction, net, postingDate } = params;
  const actorId = await resolveActorMemberId(client, params.memberId);
  if (!actorId) return null;
  if (phase === 'finalize') {
    if (gross <= 0 || deduction + net !== gross) return null;
    const acc = await findAccountsByCode(client, companyId, ['801', '254', '253'], postingDate, branchId);
    const expAcc = acc.get('801'), whAcc = acc.get('254'), payAcc = acc.get('253');
    if (!expAcc || (deduction > 0 && !whAcc) || (net > 0 && !payAcc)) return null;
    const lines: JournalLine[] = [jLine(expAcc, gross, 0)];
    if (deduction > 0 && whAcc) lines.push(jLine(whAcc, 0, deduction));
    if (net > 0 && payAcc) lines.push(jLine(payAcc, 0, net));
    const entry = await createAutoJournal(
      { client, companyId, branchId, memberId: actorId, idempotencyKey: params.idempotencyKey },
      { header: { posting_date: postingDate, description: `급여확정전표 (${params.runId})` }, lines },
      { type: 'PAYROLL_FINALIZE', id: params.runId, key: `payroll:${params.runId}:finalize` },
    );
    return { id: entry.id, document_no: entry.document_no, status: entry.status, total_amount: gross };
  }
  if (net <= 0) return null;
  const acc = await findAccountsByCode(client, companyId, ['253', '103'], postingDate, branchId);
  const payAcc = acc.get('253'), bankAcc = acc.get('103');
  if (!payAcc || !bankAcc) return null;
  const entry = await createAutoJournal(
    { client, companyId, branchId, memberId: actorId, idempotencyKey: params.idempotencyKey },
    { header: { posting_date: postingDate, description: `급여지급전표 (${params.runId})` }, lines: [jLine(payAcc, net, 0), jLine(bankAcc, 0, net)] },
    { type: 'PAYROLL_PAY', id: params.runId, key: `payroll:${params.runId}:pay` },
  );
  return { id: entry.id, document_no: entry.document_no, status: entry.status, total_amount: net };
}

export async function tryCreateExpenseApprovalJournal(params: {
  client: PoolClient; companyId: string; branchId?: string | null; memberId: string;
  claimId: string; lines: Array<{ account_id?: string | null; amount_krw: number }>;
  postingDate: string; idempotencyKey?: string | null;
}): Promise<AutoJournalResult | null> {
  const { client, companyId, branchId, postingDate } = params;
  const total = params.lines.reduce((s, l) => s + (Number(l.amount_krw) || 0), 0);
  if (total <= 0) return null;
  const actorId = await resolveActorMemberId(client, params.memberId);
  if (!actorId) return null;
  const acc = await findAccountsByCode(client, companyId, ['848', '253'], postingDate, branchId);
  const fallbackExp = acc.get('848'), apAcc = acc.get('253');
  if (!apAcc) return null;
  const jLines: JournalLine[] = [];
  for (const line of params.lines) {
    const amt = Number(line.amount_krw) || 0;
    if (amt <= 0) continue;
    const accId = line.account_id || fallbackExp;
    if (!accId) return null;
    jLines.push(jLine(accId, amt, 0));
  }
  jLines.push(jLine(apAcc, 0, total));
  const entry = await createAutoJournal(
    { client, companyId, branchId, memberId: actorId, idempotencyKey: params.idempotencyKey },
    { header: { posting_date: postingDate, description: `지출결재 비용전표 (${params.claimId})` }, lines: jLines },
    { type: 'EXPENSE_CLAIM', id: params.claimId, key: `expense:${params.claimId}:journal` },
  );
  return { id: entry.id, document_no: entry.document_no, status: entry.status, total_amount: total };
}

export async function tryCreateSalesReturnJournal(params: {
  client: PoolClient; companyId: string; branchId?: string | null; memberId?: string | null;
  returnId: string; returnDocNo: string; partyId: string;
  supplyAmount: number; taxAmount: number; postingDate: string; idempotencyKey?: string | null;
}): Promise<AutoJournalResult | null> {
  const { client, companyId, branchId, supplyAmount, taxAmount, postingDate } = params;
  const total = supplyAmount + taxAmount;
  if (supplyAmount <= 0 || total <= 0) return null;
  const actorId = await resolveActorMemberId(client, params.memberId);
  if (!actorId) return null;
  const acc = await findAccountsByCode(client, companyId, ['401', '255', '108'], postingDate, branchId);
  const revAcc = acc.get('401'), vatAcc = acc.get('255'), arAcc = acc.get('108');
  if (!revAcc || !arAcc || (taxAmount > 0 && !vatAcc)) return null;
  const lines: JournalLine[] = [jLine(revAcc, supplyAmount, 0, params.partyId)];
  if (taxAmount > 0 && vatAcc) lines.push(jLine(vatAcc, taxAmount, 0, params.partyId));
  lines.push(jLine(arAcc, 0, total, params.partyId));
  const entry = await createAutoJournal(
    { client, companyId, branchId, memberId: actorId, idempotencyKey: params.idempotencyKey },
    { header: { posting_date: postingDate, description: `매출취소전표 (반품: ${params.returnDocNo})` }, lines },
    { type: 'SALES_RETURN', id: params.returnId, key: `return:${params.returnId}:journal` },
  );
  return { id: entry.id, document_no: entry.document_no, status: entry.status, total_amount: total };
}

export async function runSalesReturnSideEffects(params: {
  client: PoolClient; companyId: string; branchId?: string | null;
  returnId: string; returnDocNo: string; action: string;
}): Promise<AutoJournalResult | null> {
  const { client, companyId, branchId, returnId, returnDocNo, action } = params;
  if (action === 'RECEIVE') {
    const locId = (await client.query<{ id: string }>(
      `SELECT l.id FROM app.stock_location l JOIN app.warehouse w ON w.company_id=l.company_id AND w.id=l.warehouse_id
       WHERE l.company_id=$1 AND l.cancelled_at IS NULL AND w.cancelled_at IS NULL AND w.status='ACTIVE' AND l.location_type='INTERNAL'
       ORDER BY l.id LIMIT 1`, [companyId])).rows[0]?.id;
    if (locId) {
      const rLines = await client.query<{ quantity: string; item_id: string; unit_price: string }>(
        `SELECT srl.quantity, sol.item_id, sol.unit_price FROM app.sales_return_line srl
         JOIN app.sales_order_line sol ON sol.company_id=srl.company_id AND sol.id=srl.sales_order_line_id
         WHERE srl.company_id=$1 AND srl.sales_return_id=$2 AND srl.cancelled_at IS NULL`, [companyId, returnId]);
      for (const rl of rLines.rows) {
        await postStockMovement(client, companyId, branchId ?? null, {
          item_id: rl.item_id, to_location_id: locId, quantity: Number(rl.quantity),
          unit_price: Number(rl.unit_price || 0), movement_date: todayKst(),
          movement_type: 'RECEIPT', source_type: 'SALES_RETURN', source_id: returnId,
        });
      }
    }
    return null;
  }
  if (action === 'REFUND') {
    const sums = (await client.query<{ party_id: string; supply: string; tax: string }>(
      `SELECT so.party_id, COALESCE(SUM(ROUND(sol.supply_amount_krw * srl.quantity / NULLIF(sol.quantity,0))),0)::bigint AS supply,
              COALESCE(SUM(ROUND(sol.tax_amount_krw * srl.quantity / NULLIF(sol.quantity,0))),0)::bigint AS tax
       FROM app.sales_return_line srl
       JOIN app.sales_order_line sol ON sol.company_id=srl.company_id AND sol.id=srl.sales_order_line_id
       JOIN app.sales_order so ON so.company_id=sol.company_id AND so.id=sol.sales_order_id
       WHERE srl.company_id=$1 AND srl.sales_return_id=$2 AND srl.cancelled_at IS NULL GROUP BY so.party_id`,
      [companyId, returnId])).rows[0];
    if (sums?.party_id && Number(sums.supply) > 0) {
      return tryCreateSalesReturnJournal({
        client, companyId, branchId: branchId ?? null, returnId, returnDocNo,
        partyId: sums.party_id, supplyAmount: Number(sums.supply), taxAmount: Number(sums.tax || 0), postingDate: todayKst(),
      });
    }
  }
  return null;
}
