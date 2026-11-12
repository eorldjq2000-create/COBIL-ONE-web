import Big from 'big.js';
import { getPool } from '@/server/db/pool';
import { withRequest } from '@/server/db/withRequest';
import { HttpError } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { createSalesJournalEntry } from '@/server/finance/createSalesJournalEntry';
import { processApprovedOrder } from '@/server/purchasing/approval';
import { isLinkEnabled } from './hasModules';

export type BackfillSummary = {
  claimed: number; delivered: number; retried: number; dead: number;
  journalsCreated: number; journalsSkipped: number; ordersIssued: number; failures: number; errors: number;
};

export async function runModuleBackfill(limit = 50): Promise<BackfillSummary> {
  const { rows } = await getPool().query<{ id: string; company_id: string; payload: any; attempt_count: number }>(
    'SELECT id, company_id, payload, attempt_count FROM app.claim_module_activation_events($1)', [limit]
  );
  const summary: BackfillSummary = {
    claimed: rows.length, delivered: 0, retried: 0, dead: 0,
    journalsCreated: 0, journalsSkipped: 0, ordersIssued: 0, failures: 0, errors: 0,
  };

  for (const event of rows) {
    const actorId = event.payload.actorId;
    const newLinks: string[] = event.payload.newLinks ?? [];
    let fail = 0;
    let firstError: string | null = null;

    try {
      await withRequest({ user_id: actorId, companyId: event.company_id }, async (client) => {
        if (newLinks.includes('L2') && (await isLinkEnabled(client, event.company_id, 'L2'))) {
          const shipments = await client.query<{
            id: string; document_no: string; branch_id: string | null; party_id: string; shipped_on: string;
          }>(
            `SELECT s.id, s.document_no, s.branch_id, COALESCE(s.party_id, o.party_id) AS party_id,
                    (COALESCE(s.shipped_at, s.updated_at) AT TIME ZONE 'Asia/Seoul')::date::text AS shipped_on
             FROM app.shipment s LEFT JOIN app.sales_order o ON o.company_id = s.company_id AND o.id = s.sales_order_id
             WHERE s.company_id = $1 AND s.status = 'SHIPPED' AND s.cancelled_at IS NULL
               AND NOT EXISTS (SELECT 1 FROM app.journal_entry j WHERE j.company_id = s.company_id AND j.source_type = 'SHIPMENT' AND j.source_id = s.id AND j.cancelled_at IS NULL)
             ORDER BY s.shipped_at, s.id LIMIT 500`, [event.company_id]
          );

          for (const s of shipments.rows) {
            const lines = await client.query<{
              quantity: string; supply_amount_krw: string | null; tax_amount_krw: string | null;
              order_qty: string | null; order_supply: string | null; order_tax: string | null;
            }>(
              `SELECT sl.quantity, sl.supply_amount_krw, sl.tax_amount_krw, ol.quantity AS order_qty, ol.supply_amount_krw AS order_supply, ol.tax_amount_krw AS order_tax
               FROM app.shipment_line sl LEFT JOIN app.sales_order_line ol ON ol.company_id = sl.company_id AND ol.id = sl.sales_order_line_id
               WHERE sl.company_id = $1 AND sl.shipment_id = $2 AND sl.cancelled_at IS NULL`, [event.company_id, s.id]
            );

            let supply = 0; let tax = 0;
            for (const l of lines.rows) {
              if (l.order_supply !== null && l.order_qty !== null && Number(l.order_qty) > 0) {
                const ratio = new Big(l.quantity).div(l.order_qty);
                supply += Number(new Big(l.order_supply).times(ratio).round());
                tax += Number(new Big(l.order_tax ?? '0').times(ratio).round());
              } else if (l.supply_amount_krw !== null) {
                supply += Number(l.supply_amount_krw);
                tax += Number(l.tax_amount_krw ?? 0);
              }
            }
            if (supply + tax <= 0) { summary.journalsSkipped++; continue; }

            await client.query('SAVEPOINT pgr65c_bf');
            try {
              await createSalesJournalEntry({
                client, companyId: event.company_id, branchId: s.branch_id, user_id: actorId,
                shipmentId: s.id, shipmentDocNo: s.document_no, partyId: s.party_id,
                supplyAmount: supply, taxAmount: tax, totalAmount: supply + tax, idempotencyKey: null, postingDate: s.shipped_on,
              });
              await client.query('RELEASE SAVEPOINT pgr65c_bf');
              summary.journalsCreated++;
            } catch (err: any) {
              if (err instanceof HttpError && err.code === 'PERIOD_CLOSED') {
                await client.query('ROLLBACK TO SAVEPOINT pgr65c_bf');
                await client.query('SAVEPOINT pgr65c_bf');
                try {
                  await createSalesJournalEntry({
                    client, companyId: event.company_id, branchId: s.branch_id, user_id: actorId,
                    shipmentId: s.id, shipmentDocNo: s.document_no, partyId: s.party_id,
                    supplyAmount: supply, taxAmount: tax, totalAmount: supply + tax, idempotencyKey: null,
                    postingDate: todayKst(), memoPrefix: '[소급 생성] ',
                  });
                  await client.query('RELEASE SAVEPOINT pgr65c_bf');
                  summary.journalsCreated++;
                } catch (retryErr: any) {
                  await client.query('ROLLBACK TO SAVEPOINT pgr65c_bf');
                  if (retryErr?.code === '23505') summary.journalsSkipped++;
                  else { fail++; if (!firstError) firstError = retryErr?.code || 'UNKNOWN'; }
                }
              } else {
                await client.query('ROLLBACK TO SAVEPOINT pgr65c_bf');
                if (err?.code === '23505') summary.journalsSkipped++;
                else { fail++; if (!firstError) firstError = err?.code || 'UNKNOWN'; }
              }
            }
          }
        }

        if (newLinks.includes('L3') && (await isLinkEnabled(client, event.company_id, 'L3'))) {
          const poRows = await client.query<{ instance_id: string; document_id: string }>(
            `SELECT ai.id AS instance_id, ai.document_id FROM app.approval_instance ai
             JOIN app.purchase_order po ON po.company_id = ai.company_id AND po.id = ai.document_id
             WHERE ai.company_id = $1 AND ai.status = 'APPROVED' AND ai.document_type IN ('PO', 'PURCHASE_ORDER')
               AND ai.cancelled_at IS NULL AND po.status = 'DRAFT' AND po.cancelled_at IS NULL ORDER BY ai.id LIMIT 500`, [event.company_id]
          );
          for (const po of poRows.rows) {
            await client.query('SAVEPOINT pgr65c_bf');
            try {
              await processApprovedOrder(client, event.company_id, actorId, po.document_id, po.instance_id);
              await client.query('RELEASE SAVEPOINT pgr65c_bf');
              summary.ordersIssued++;
            } catch (err: any) {
              await client.query('ROLLBACK TO SAVEPOINT pgr65c_bf');
              fail++;
              if (!firstError) firstError = err?.code || 'UNKNOWN';
            }
          }
        }

        if (fail === 0) {
          await client.query(
            `UPDATE app.outbox_event SET status = 'DELIVERED', leased_until = NULL, last_error = NULL, updated_at = clock_timestamp()
             WHERE id = $1 AND company_id = $2 AND topic = 'modules_activated'`, [event.id, event.company_id]
          );
          summary.delivered++;
        } else {
          const nextAttempt = event.attempt_count + 1;
          const nextStatus = nextAttempt >= 3 ? 'DEAD' : 'RETRY';
          await client.query(
            `UPDATE app.outbox_event SET status = $3, attempt_count = $4, available_at = clock_timestamp() + interval '10 minutes',
                 leased_until = NULL, last_error = $5, updated_at = clock_timestamp()
             WHERE id = $1 AND company_id = $2 AND topic = 'modules_activated'`,
            [event.id, event.company_id, nextStatus, nextAttempt, firstError || 'UNKNOWN']
          );
          if (nextStatus === 'DEAD') summary.dead++; else summary.retried++;
          summary.failures += fail;
        }
      });
    } catch (topErr: any) {
      try {
        await withRequest({ user_id: actorId, companyId: event.company_id }, async (client) => {
          const nextAttempt = event.attempt_count + 1;
          const nextStatus = nextAttempt >= 3 ? 'DEAD' : 'RETRY';
          await client.query(
            `UPDATE app.outbox_event SET status = $3, attempt_count = $4, available_at = clock_timestamp() + interval '10 minutes',
                 leased_until = NULL, last_error = $5, updated_at = clock_timestamp()
             WHERE id = $1 AND company_id = $2 AND topic = 'modules_activated'`,
            [event.id, event.company_id, nextStatus, nextAttempt, topErr?.code || 'UNKNOWN']
          );
          if (nextStatus === 'DEAD') summary.dead++; else summary.retried++;
          summary.failures += 1;
        });
      } catch {
        summary.errors++;
      }
    }
  }
  return summary;
}
