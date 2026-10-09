import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { worksheetToJson, extractCellValue } from '@/lib/excel/exceljsRead';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { validateSpreadsheetFile, validateMagicBytes, MAX_SHEETS, MAX_ROWS } from '@/lib/excelValidation';
import { autoMap, validateRow, ImportField } from '@/lib/inventory/importColumns';
import { executeExcelImportCommit, ValidatedImportRow, ExistingInventoryItem } from '@/services/inventory/excelImportCommit';

function safeNum(val: unknown, fallback: number): number {
  if (val === undefined || val === null || val === '') return fallback;
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.status !== 200 || !authResult.uid || !authResult.userData) {
      return NextResponse.json({ success: false, error: authResult.error || '인증에 실패했습니다.' }, { status: authResult.status !== 200 ? authResult.status : 401 });
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) return NextResponse.json({ success: false, error: '소속 회사 정보(company_code)가 없습니다.' }, { status: 400 });

    const db = getAdminDb();
    const canWrite = await checkWritePermission(authResult.uid, company_code, 'canManageWarehouse', db);
    if (!canWrite) return NextResponse.json({ success: false, error: '창고/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const listId = String(formData.get('listId') || '').trim();
    const folderId = String(formData.get('folderId') || '').trim();
    const folderType = String(formData.get('folderType') || 'GENERAL').toUpperCase();
    const mode = String(formData.get('mode') || 'commit').toLowerCase();
    const rawMappingStr = formData.get('mapping');

    if (!listId) return NextResponse.json({ success: false, error: 'listId가 누락되었습니다.' }, { status: 400 });
    if (!file) return NextResponse.json({ success: false, error: '업로드할 엑셀 파일이 누락되었습니다.' }, { status: 400 });

    const basicFileError = validateSpreadsheetFile(file);
    if (basicFileError) return NextResponse.json({ success: false, error: basicFileError }, { status: 400 });

    const buffer = Buffer.from(await file.arrayBuffer());
    const ext = file.name.toLowerCase().match(/\.[^.]+$/)?.[0] || '';
    const magicError = validateMagicBytes(buffer, ext);
    if (magicError) return NextResponse.json({ success: false, error: magicError }, { status: 400 });

    const ExcelJS = await import('exceljs');
    const workbook = new ExcelJS.default.Workbook();
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);

    if (workbook.worksheets.length > MAX_SHEETS) {
      return NextResponse.json({ success: false, error: `과도한 시트 개수입니다 (최대 ${MAX_SHEETS}개).` }, { status: 400 });
    }

    const worksheet = workbook.worksheets[0];
    if (!worksheet) return NextResponse.json({ success: false, error: '엑셀 파일에 시트가 존재하지 않습니다.' }, { status: 400 });

    const headerRow = worksheet.getRow(1);
    const headers: string[] = [];
    headerRow.eachCell({ includeEmpty: false }, (cell) => {
      const cellVal = extractCellValue(cell.value);
      if (cellVal !== undefined && cellVal !== null) {
        const h = String(cellVal).trim();
        if (h.length > 0) headers.push(h);
      }
    });

    let mapping: Record<string, ImportField | null>;
    if (rawMappingStr && typeof rawMappingStr === 'string') {
      try { mapping = JSON.parse(rawMappingStr); } catch { mapping = autoMap(headers); }
    } else {
      mapping = autoMap(headers);
    }
    const unmappedHeaders = headers.filter((h) => !mapping[h]);

    const jsonData = worksheetToJson<Record<string, unknown>>(worksheet, { withRowNumber: true });
    if (jsonData.length > MAX_ROWS) {
      return NextResponse.json({ success: false, error: `최대 행 수를 초과했습니다 (최대 ${MAX_ROWS}행).` }, { status: 400 });
    }

    const itemsRef = db.collection('Companies').doc(company_code).collection('Lists').doc(listId).collection('Items');
    const existingSnapshot = await itemsRef.get();
    const existingItems: ExistingInventoryItem[] = existingSnapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        item_name: typeof data.item_name === 'string' ? data.item_name : '',
        sku_code: typeof data.sku_code === 'string' ? data.sku_code : '',
        quantity: safeNum(data.quantity, 0),
        safety_stock: safeNum(data.safety_stock, 10),
        price: safeNum(data.price, 0),
        price_history: Array.isArray(data.price_history) ? data.price_history : [],
        lot_tracked: Boolean(data.lot_tracked),
        is_food: Boolean(data.is_food),
        lot_assigned_qty: safeNum(data.lot_assigned_qty, 0),
        lot_counter_mismatch: Boolean(data.lot_counter_mismatch),
      };
    });

    const validatedRows: ValidatedImportRow[] = jsonData.map((row, idx) => {
      const rowNum = typeof row.__row === 'number' ? row.__row : idx + 2;
      const { values, errors } = validateRow(row, mapping, folderType);
      return { row: rowNum, values, raw: row, errors };
    });

    if (mode === 'preview') {
      let validCount = 0;
      let invalidCount = 0;
      let newCount = 0;
      let updateCount = 0;

      const previewRows = validatedRows.map((item) => {
        const itemName = String(item.values.item_name || '').trim();
        const skuCode = item.values.sku_code !== undefined ? String(item.values.sku_code).trim() : '';
        const isExisting = itemName.length > 0 && existingItems.some(
          (i) => i.item_name === itemName && (i.sku_code || '').trim() === skuCode
        );
        const action: 'new' | 'update' = isExisting ? 'update' : 'new';
        if (item.errors.length === 0) {
          validCount++;
          if (action === 'new') newCount++;
          else updateCount++;
        } else {
          invalidCount++;
        }
        return { row: item.row, item_name: itemName, action, errors: item.errors, values: item.values };
      });

      return NextResponse.json({
        mode: 'preview', headers, mapping, unmappedHeaders, rows: previewRows,
        summary: { total: previewRows.length, valid: validCount, invalid: invalidCount, new: newCount, update: updateCount },
      }, { status: 200 });
    }

    if (validatedRows.length === 0) {
      return NextResponse.json({ success: false, error: '유효한 자재 데이터(자재명)를 찾을 수 없습니다.' }, { status: 400 });
    }

    const userName = String(authResult.userData.name || authResult.userData.display_name || '관리자');
    const commitResult = await executeExcelImportCommit({
      db, company_code, listId, folderId, folderType, uid: authResult.uid, userName, rows: validatedRows, existingItems,
    });

    if (commitResult.totalProcessed === 0 && commitResult.failedRows.length === 0) {
      return NextResponse.json({ success: false, error: '유효한 자재 데이터(자재명)를 찾을 수 없습니다.' }, { status: 400 });
    }

    return NextResponse.json(commitResult, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
