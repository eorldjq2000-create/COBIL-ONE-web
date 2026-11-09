import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { getPortalDocumentDownload } from '@/server/portal/w4/documents';
import { getObjectStore } from '@/server/storage/objectStore';
import { presignUrl } from '@/server/storage/presign';
import { DOWNLOAD_URL_TTL_SEC } from '@/server/files/types';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  handler: async ({ client, session, params }) => {
    const { file, access } = await getPortalDocumentDownload(client, session, params.id);

    if (process.env.OBJECT_STORE === 'r2') {
      return {
        download_url: presignUrl({
          method: 'GET',
          bucket: file.bucket,
          key: file.object_key,
          expiresSec: DOWNLOAD_URL_TTL_SEC,
          accountId: process.env.R2_ACCOUNT_ID,
          accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
          secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
        }),
        expires_in: DOWNLOAD_URL_TTL_SEC,
        document_id: access.document_id,
      };
    }

    const data = await getObjectStore().get(file.object_key);
    return new Response(new Uint8Array(data), {
      status: 200,
      headers: {
        'content-type': file.mime_type || 'application/octet-stream',
        'content-length': String(data.byteLength),
        'content-disposition': `attachment; filename="${encodeURIComponent(file.original_name)}"`,
      },
    });
  },
});
