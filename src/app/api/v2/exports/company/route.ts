import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { CreateCompanyExportSchema } from '@/server/export/types';
import { createCompanyExportJob, processCompanyExport } from '@/server/export/companyExportService';

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'data_export',
  requireMfa: true,
  schema: CreateCompanyExportSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, branchId, user_id, input } = ctx;

    if (input.company_id && input.company_id !== companyId) {
      throw new HttpError(404, 'NOT_FOUND', '회사를 찾을 수 없습니다');
    }
    if (input.companyId && input.companyId !== companyId) {
      throw new HttpError(404, 'NOT_FOUND', '회사를 찾을 수 없습니다');
    }

    const job = await createCompanyExportJob(client, companyId, branchId ?? null, user_id, input);
    const finishedJob = await processCompanyExport(client, job.id, companyId);

    return {
      export_job: finishedJob,
    };
  },
});

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'data_export',
  requireMfa: true,
  readOnly: true,
  handler: async (ctx) => {
    const { client, companyId } = ctx;
    const res = await client.query(
      `SELECT * FROM app.company_export_job
       WHERE company_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [companyId]
    );
    return {
      items: res.rows,
    };
  },
});
