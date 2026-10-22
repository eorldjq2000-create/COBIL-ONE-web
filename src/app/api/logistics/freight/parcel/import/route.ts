import { NextRequest } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { runFreightRoute } from '@/lib/logistics/freightRoute';
import { importParcelBill } from '@/services/logistics/freightBillImport';

function err(msg: string, status: number, code?: string) {
  return Object.assign(new Error(msg), { status, code });
}

export async function POST(req: NextRequest) {
  return runFreightRoute(
    req,
    'W',
    async ({ cc, uid, userData }) => {
      const contentLength = req.headers.get('content-length');
      if (contentLength) {
        const len = Number(contentLength);
        if (Number.isFinite(len) && len > 3_145_728) {
          throw err('파일 크기가 너무 큽니다 (최대 3MB).', 413, 'FILE_TOO_LARGE');
        }
      }

      let formData: FormData;
      try {
        formData = await req.formData();
      } catch {
        throw err('올바른 폼 데이터가 아닙니다.', 400, 'INVALID_FORM');
      }

      const month = formData.get('month');
      const carrier = formData.get('carrier');
      const file = formData.get('file');

      if (typeof month !== 'string' || typeof carrier !== 'string' || !file || typeof (file as any).arrayBuffer !== 'function') {
        throw err('폼 입력값이 올바르지 않습니다.', 400, 'INVALID_FORM');
      }

      const fileObj = file as File;
      if (fileObj.size > 2_097_152) {
        throw err('파일 크기는 2MB 이하여야 합니다.', 413, 'FILE_TOO_LARGE');
      }

      const bytes = Buffer.from(await fileObj.arrayBuffer());
      const fileName = fileObj.name || '';

      const body = await importParcelBill(
        db,
        cc,
        { month, carrier, fileName, bytes },
        { uid, userData }
      );

      return { body, status: 200 };
    },
    '택배 청구서 올리기에 실패했습니다.'
  );
}
