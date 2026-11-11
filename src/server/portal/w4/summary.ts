import type { PoolClient } from 'pg';
import type { PortalSessionContext } from './types';

export interface PortalSummaryDto {
  in_progress_orders: number;
  shipments_this_month: number;
  receivable_balance: number;
}

export async function getPortalSummary(
  client: PoolClient,
  session: PortalSessionContext
): Promise<PortalSummaryDto> {
  const query = `
    SELECT
      (
        SELECT COUNT(*)::int
        FROM app.sales_order so
        WHERE so.company_id = $1
          AND so.party_id = $2
          AND so.status IN ('APPROVED', 'PARTIALLY_FULFILLED')
      ) AS in_progress_orders,
      (
        SELECT COUNT(*)::int
        FROM app.shipment s
        JOIN app.sales_order so ON so.id = s.sales_order_id AND so.company_id = s.company_id
        WHERE s.company_id = $1
          AND so.party_id = $2
          AND s.status <> 'CANCELLED'
          AND date_trunc('month', (COALESCE(s.shipped_at, s.created_at) AT TIME ZONE 'Asia/Seoul')) =
              date_trunc('month', (now() AT TIME ZONE 'Asia/Seoul'))
      ) AS shipments_this_month,
      (
        SELECT COALESCE(SUM(oi.original_amount_krw - COALESCE(alloc.allocated_krw, 0)), 0)::bigint
        FROM app.open_item oi
        LEFT JOIN app.journal_line jl ON jl.id = oi.journal_line_id
        LEFT JOIN app.journal_entry je ON je.id = jl.journal_entry_id
        LEFT JOIN (
          SELECT debit_open_item_id, SUM(amount_krw)::bigint AS allocated_krw
          FROM app.open_item_allocation
          WHERE company_id = $1
          GROUP BY debit_open_item_id
        ) alloc ON alloc.debit_open_item_id = oi.id
        WHERE oi.company_id = $1
          AND oi.party_id = $2
          AND oi.ledger_side = 'AR'
          AND oi.status IN ('OPEN', 'PARTIALLY_SETTLED')
          AND oi.original_amount_krw > 0
          AND (
            je.status = 'POSTED'
            OR (je.id IS NULL AND (
              SELECT COUNT(*) FROM app.journal_entry je_sub
              JOIN app.journal_line jl_sub ON jl_sub.journal_entry_id = je_sub.id
              WHERE jl_sub.company_id = $1 AND jl_sub.party_id = $2
            ) = 0)
          )
      ) AS receivable_balance;
  `;

  const res = await client.query(query, [session.companyId, session.partyId]);
  const row = res.rows[0];

  return {
    in_progress_orders: Number(row?.in_progress_orders ?? 0),
    shipments_this_month: Number(row?.shipments_this_month ?? 0),
    receivable_balance: Number(row?.receivable_balance ?? 0),
  };
}
