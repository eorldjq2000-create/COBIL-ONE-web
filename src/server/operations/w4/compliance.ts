import type { Client } from 'pg';
import type { ComplianceSummaryReport } from './types';

export async function getComplianceReport(
  client: Client,
  companyId: string
): Promise<ComplianceSummaryReport> {
  // 1. 보존 정책 현황
  const policyRes = await client.query<{ data_class: string }>(
    `SELECT DISTINCT data_class FROM app.retention_policy
     WHERE company_id = $1 AND valid_from <= CURRENT_DATE
       AND (valid_to IS NULL OR valid_to >= CURRENT_DATE)`,
    [companyId]
  );

  // 2. 활성 법적 보류 현황
  const holdRes = await client.query<{ count: string }>(
    `SELECT count(*) as count FROM app.legal_hold
     WHERE company_id = $1 AND status = 'ACTIVE'`,
    [companyId]
  );

  // 3. 파기 작업 현황
  const destRes = await client.query<{ status: string; count: string }>(
    `SELECT status, count(*) as count FROM app.destruction_job
     WHERE company_id = $1
     GROUP BY status`,
    [companyId]
  );

  const destMap: Record<string, number> = {};
  let totalDest = 0;
  for (const row of destRes.rows) {
    const c = Number(row.count);
    destMap[row.status] = c;
    totalDest += c;
  }

  // 4. 개인정보 처리 요청 현황
  const privRes = await client.query<{ status: string; is_overdue: boolean; count: string }>(
    `SELECT status, (due_at < clock_timestamp() AND status != 'COMPLETED') as is_overdue,
            count(*) as count
     FROM app.privacy_request
     WHERE company_id = $1 AND cancelled_at IS NULL
     GROUP BY status, is_overdue`,
    [companyId]
  );

  let privTotal = 0;
  let privReceived = 0;
  let privInProgress = 0;
  let privCompleted = 0;
  let privOverdue = 0;

  for (const r of privRes.rows) {
    const c = Number(r.count);
    privTotal += c;
    if (r.status === 'RECEIVED') privReceived += c;
    if (r.status === 'IN_PROGRESS') privInProgress += c;
    if (r.status === 'COMPLETED') privCompleted += c;
    if (r.is_overdue) privOverdue += c;
  }

  // 5. 최근 백업 현황
  const backupRes = await client.query<{ id: string; status: string; completed_at: Date | null }>(
    `SELECT id, status, completed_at FROM app.backup_run
     WHERE company_id = $1
     ORDER BY started_at DESC LIMIT 1`,
    [companyId]
  );
  const latestBackup = backupRes.rows[0];

  // 6. 최근 복구 드릴 현황
  const drillRes = await client.query<{ id: string; status: string; drilled_at: Date }>(
    `SELECT id, status, drilled_at FROM app.restore_drill
     WHERE company_id = $1
     ORDER BY drilled_at DESC LIMIT 1`,
    [companyId]
  );
  const latestDrill = drillRes.rows[0];

  return {
    company_id: companyId,
    generated_at: new Date().toISOString(),
    retention_policies: {
      total_active: policyRes.rows.length,
      classes: policyRes.rows.map((r) => r.data_class),
    },
    legal_holds: {
      total_active: Number(holdRes.rows[0]?.count ?? 0),
    },
    destruction_jobs: {
      total: totalDest,
      requested: destMap.REQUESTED ?? 0,
      approved: destMap.APPROVED ?? 0,
      executing: destMap.EXECUTING ?? 0,
      completed: destMap.COMPLETED ?? 0,
      failed: destMap.FAILED ?? 0,
      blocked: destMap.BLOCKED ?? 0,
    },
    privacy_requests: {
      total: privTotal,
      received: privReceived,
      in_progress: privInProgress,
      completed: privCompleted,
      overdue: privOverdue,
    },
    backups: {
      latest_run_id: latestBackup?.id ?? null,
      latest_status: latestBackup?.status ?? null,
      latest_completed_at: latestBackup?.completed_at ? latestBackup.completed_at.toISOString() : null,
    },
    restore_drills: {
      latest_drill_id: latestDrill?.id ?? null,
      latest_status: latestDrill?.status ?? null,
      latest_drilled_at: latestDrill?.drilled_at ? latestDrill.drilled_at.toISOString() : null,
    },
  };
}
