import { createHash } from 'node:crypto';
import { formatErrorResponse } from '@/server/http/errors';

export const runtime = 'nodejs';

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const company_code = url.searchParams.get('company_code');
  const job_id = url.searchParams.get('job_id');

  if (!company_code || !company_code.trim() || !job_id || !job_id.trim()) {
    return formatErrorResponse(
      400,
      'VALIDATION_ERROR',
      'company_code 및 job_id 쿼리 파라미터가 필요합니다'
    );
  }

  const cleanCompanyCode = company_code.trim();
  const cleanJobId = job_id.trim();

  const token = createHash('sha256')
    .update(`recruiting:${cleanCompanyCode}:${cleanJobId}`)
    .digest('base64url');

  return Response.json(
    {
      token,
      company_code: cleanCompanyCode,
      job_id: cleanJobId,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=60, s-maxage=300',
      },
    }
  );
}
