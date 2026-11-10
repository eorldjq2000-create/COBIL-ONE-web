import { defineRoute } from '@/server/http/defineRoute';
import { getComplianceReport } from '@/server/operations/w4/compliance';

export const GET = defineRoute({
  method: 'GET',
  action: 'manage',
  resourceType: 'retention_policy',
  requireMfa: true,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId } = ctx;
    const report = await getComplianceReport(client, companyId);
    return {
      report: {
        ...report,
        active_holds_count: report.legal_holds.total_active,
      },
    };
  },
});
