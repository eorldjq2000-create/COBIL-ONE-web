import { defineRoute } from '@/server/http/defineRoute';
import { formatErrorResponse, HttpError } from '@/server/http/errors';
import { getObjectStore } from '@/server/storage/objectStore';
import { recordDownload } from '@/server/audit/recordAccess';

const downloadHandler = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'data_export',
  requireMfa: true,
  handler: async (ctx) => {
    const { client, companyId, params } = ctx;
    const exportId = params?.id;

    if (!exportId) {
      throw new HttpError(400, 'BAD_REQUEST', '작업 식별자가 필요합니다');
    }

    const jobRes = await client.query(
      `SELECT *,
              (expires_at IS NOT NULL AND expires_at <= clock_timestamp()) AS is_expired
       FROM app.company_export_job
       WHERE id = $1 AND company_id = $2
       FOR UPDATE`,
      [exportId, companyId]
    );

    if (jobRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '내보내기 작업을 찾을 수 없습니다');
    }

    const job = jobRes.rows[0];

    if (job.status === 'EXPIRED' || job.is_expired) {
      if (job.status !== 'EXPIRED') {
        await client.query(
          `UPDATE app.company_export_job
           SET status = 'EXPIRED', updated_at = clock_timestamp()
           WHERE id = $1 AND company_id = $2`,
          [exportId, companyId]
        );
      }
      throw new HttpError(410, 'EXPIRED', '만료된 내보내기 작업입니다');
    }

    if (job.status !== 'DONE' || !job.file_object_key) {
      throw new HttpError(409, 'CONFLICT', `다운로드할 수 없는 상태입니다: ${job.status}`);
    }

    await client.query(
      `UPDATE app.company_export_job
       SET download_count = download_count + 1,
           downloaded_at = clock_timestamp(),
           updated_at = clock_timestamp()
       WHERE id = $1 AND company_id = $2`,
      [exportId, companyId]
    );

    // 명시적 다운로드 감사 이벤트 기록 (트리거 부수효과와 분리된 단독 감사 로그)
    await client.query(
      `SELECT app.log_company_export_download($1, $2)`,
      [exportId, companyId]
    );

    await recordDownload(client, 'company_export', exportId);

    return { export_job: job };
  },
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  const params = await context.params;
  const response = await downloadHandler(req, { params });
  if (response.status !== 200) return response;

  try {
    const data = await response.json();
    const job = data.export_job;
    const fileBytes = await getObjectStore().get(job.file_object_key);

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(fileBytes);
        controller.close();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'content-type': 'application/zip',
        'content-disposition': `attachment; filename="company_export_${job.id}.zip"`,
        'content-length': String(fileBytes.byteLength),
      },
    });
  } catch (err) {
    console.error('[company/download] failed', err);
    return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '파일 다운로드 처리 중 오류가 발생했습니다');
  }
}
