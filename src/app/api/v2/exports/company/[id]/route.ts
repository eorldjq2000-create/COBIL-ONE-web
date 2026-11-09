import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { getCompanyExportJob } from '@/server/export/companyExportService';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'data_export',
  requireMfa: true,
  handler: async (ctx) => {
    const { client, companyId, params } = ctx;
    const jobId = params?.id;

    if (!jobId) {
      throw new HttpError(400, 'BAD_REQUEST', '작업 식별자가 필요합니다');
    }

    const job = await getCompanyExportJob(client, jobId, companyId);
    if (!job) {
      throw new HttpError(404, 'NOT_FOUND', '내보내기 작업을 찾을 수 없습니다');
    }

    return {
      export_job: job,
    };
  },
});
