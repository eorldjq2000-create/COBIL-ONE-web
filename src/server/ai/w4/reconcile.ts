import type { PoolClient } from 'pg';

export interface AiReconcileResult {
  company_id: string;
  orphaned_interactions_count: number;
  unlinked_usage_count: number;
  details: {
    orphaned_interaction_ids: string[];
    unlinked_ledger_ids: string[];
  };
}

export async function reconcileAiUsage(
  client: PoolClient,
  companyId: string
): Promise<AiReconcileResult> {
  const orphanedRes = await client.query(
    `SELECT i.id
     FROM app.ai_interaction i
     LEFT JOIN app.ai_usage_ledger u ON u.interaction_id = i.id
     WHERE i.company_id = $1
       AND i.status = 'COMPLETED'
       AND i.cancelled_at IS NULL
       AND u.id IS NULL
     LIMIT 100`,
    [companyId]
  );

  const unlinkedRes = await client.query(
    `SELECT u.id
     FROM app.ai_usage_ledger u
     LEFT JOIN app.ai_interaction i ON i.id = u.interaction_id
     WHERE u.company_id = $1
       AND u.cancelled_at IS NULL
       AND u.interaction_id IS NOT NULL
       AND i.id IS NULL
     LIMIT 100`,
    [companyId]
  );

  const orphanedIds = orphanedRes.rows.map((r) => r.id);
  const unlinkedIds = unlinkedRes.rows.map((r) => r.id);

  return {
    company_id: companyId,
    orphaned_interactions_count: orphanedIds.length,
    unlinked_usage_count: unlinkedIds.length,
    details: {
      orphaned_interaction_ids: orphanedIds,
      unlinked_ledger_ids: unlinkedIds,
    },
  };
}
