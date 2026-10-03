export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { authorizePriceList, priceListError } from '../_auth';
import { validateSpreadsheetFile, validateMagicBytes, MAX_SHEETS } from '@/lib/excelValidation';
import { worksheetToJson } from '@/lib/excel/exceljsRead';
import { previewImport, commitImport, IMPORT_MAX_ROWS } from '@/services/sales/priceListImport';
import { parseImportRows } from './importParse';
import { toKstDateString } from '@/lib/kst';

const bad = (error: string, code = 'INVALID_INPUT') => NextResponse.json({ success: false, error, code }, { status: 400 });

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizePriceList(req, 'W');
    if (auth instanceof NextResponse) return auth;
    const form = await req.formData();
    const file = form.get('file') as File | null;
    const mode = String(form.get('mode') || 'preview').toLowerCase();
    const allowFree = String(form.get('allowFree') || 'false') === 'true';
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
    if (workbook.worksheets.length > MAX_SHEETS) return bad(`시트는 최대 ${MAX_SHEETS}개까지 허용됩니다.`);
    const sheet = workbook.worksheets[0];
    if (!sheet) return bad('엑셀 파일에 시트가 없습니다.');
    const raw = worksheetToJson<Record<string, unknown>>(sheet, { withRowNumber: true });
    if (raw.length === 0) return bad('데이터 행이 없습니다.');
    if (raw.length > IMPORT_MAX_ROWS) return bad(`최대 ${IMPORT_MAX_ROWS}행까지 가져올 수 있습니다.`, 'ROW_LIMIT');

    const { rows, errors } = parseImportRows(raw, toKstDateString());
    if (mode === 'preview') {
      const res = await previewImport(auth.company_code, rows, allowFree);
      const results = [...res.results, ...errors.map(e => ({ ...e, status: 'error' as const }))].sort((a, b) => a.row - b.row);
      const summary = { ...res.summary, error: res.summary.error + errors.length };
      return NextResponse.json({ success: true, results, summary, freeCount: res.freeCount });
    }
    const idKey = req.headers.get('x-idempotency-key') || req.headers.get('idempotency-key');
    if (!idKey) return bad('commit 모드에는 Idempotency-Key 헤더가 필요합니다.', 'INVALID_INPUT');
    const rawBaseRevs = form.get('base_revs');
    if (!rawBaseRevs) return bad('base_revs 가 필요합니다.', 'INVALID_INPUT');
    let baseRevs: Record<string, number> = {};
    try { baseRevs = JSON.parse(String(rawBaseRevs)); } catch { return bad('base_revs 형식 오류'); }
    if (!baseRevs || typeof baseRevs !== 'object' || Array.isArray(baseRevs)) {
      return bad('base_revs 는 객체여야 합니다.', 'INVALID_INPUT');
    }
    const res = await commitImport(auth.company_code, auth.uid, rows, allowFree, baseRevs);
    const failed = [...res.failed, ...errors].sort((a, b) => a.row - b.row);
    return NextResponse.json({ success: true, applied: res.applied, unchanged: res.unchanged, failed });
  } catch (error) {
    return priceListError(error);
  }
}
