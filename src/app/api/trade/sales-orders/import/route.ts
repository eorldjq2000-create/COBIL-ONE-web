export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { validateSpreadsheetFile, validateMagicBytes, MAX_SHEETS } from '@/lib/excelValidation';
import { worksheetToJson } from '@/lib/excel/exceljsRead';
import {
  previewSalesOrderImport,
  commitSalesOrderImport,
} from '@/services/sales/salesOrderImport';
import { IMPORT_MAX_ROWS } from '@/services/sales/salesOrderImport.parse';
import { apiError } from '@/lib/apiErrorResponse';

const bad = (error: string, code = 'INVALID_INPUT') =>
  NextResponse.json({ success: false, error, code }, { status: 400 });

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code not found in token' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const callerRole = auth.userData.role as string | undefined;
    if (callerRole !== 'master' && callerRole !== 'admin') {
      const hasPerm = await checkWritePermission(auth.uid, company_code, 'canWriteSales', adminDb);
      if (!hasPerm) {
        return NextResponse.json(
          { error: 'Forbidden: Insufficient permissions (canWriteSales required)' },
          { status: 403 }
        );
      }
    }

    const form = await req.formData();
    const file = form.get('file') as File | null;
    const mode = String(form.get('mode') || 'preview').toLowerCase();

    if (!file) return bad('업로드할 엑셀 파일이 없습니다.');
    if (mode !== 'preview' && mode !== 'commit') return bad('mode 는 preview|commit 이어야 합니다.');

    const fileError = validateSpreadsheetFile(file);
    if (fileError) return bad(fileError);

    const buffer = Buffer.from(await file.arrayBuffer());
    const ext = file.name.toLowerCase().match(/\.[^.]+$/)?.[0] || '';
    if (ext !== '.xlsx') return bad('.xlsx 파일만 지원합니다.', 'INVALID_FILE_TYPE');

    const magicError = validateMagicBytes(buffer, ext);
    if (magicError) return bad(magicError);

    const ExcelJS = await import('exceljs');
    const workbook = new ExcelJS.default.Workbook();
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);

    if (workbook.worksheets.length > MAX_SHEETS) {
      return bad(`시트는 최대 ${MAX_SHEETS}개까지 허용됩니다.`);
    }
    const sheet = workbook.worksheets[0];
    if (!sheet) return bad('엑셀 파일에 시트가 없습니다.', 'EMPTY_SHEET');

    const raw = worksheetToJson<Record<string, unknown>>(sheet, { withRowNumber: true });
    if (raw.length === 0) return bad('데이터 행이 없습니다.', 'EMPTY_DATA');
    if (raw.length > IMPORT_MAX_ROWS) {
      return bad(`최대 ${IMPORT_MAX_ROWS}행까지 가져올 수 있습니다.`, 'ROW_LIMIT');
    }

    if (mode === 'preview') {
      const res = await previewSalesOrderImport(adminDb, company_code, raw);
      return NextResponse.json({ success: true, ...res });
    }

    const idKey = req.headers.get('x-idempotency-key') || req.headers.get('idempotency-key');
    if (!idKey) {
      return bad('commit 모드에는 Idempotency-Key 헤더가 필요합니다.', 'INVALID_INPUT');
    }

    const res = await commitSalesOrderImport(adminDb, company_code, auth.uid, auth.userData, raw, idKey);
    if (res.errors && res.errors.length > 0) {
      return NextResponse.json({ success: false, committed: 0, errors: res.errors }, { status: 400 });
    }
    return NextResponse.json({ success: true, ...res });
  } catch (error: unknown) {
    console.error('API /trade/sales-orders/import error:', error);
    return apiError(error, '수주 엑셀 가져오기 중 오류가 발생했습니다.', 500);
  }
}
