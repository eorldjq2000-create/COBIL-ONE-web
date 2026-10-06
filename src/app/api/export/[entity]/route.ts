export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkRateLimit } from '@/lib/rateLimit';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { toKstDateString } from '@/lib/kst';
import { EXPORT_SPECS, toRows, toCsv, type ExportEntity } from '@/lib/export/entityExport';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ entity: string }> | { entity: string } }
) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { company_code, uid } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 400 });
    }

    const { entity } = await Promise.resolve(context.params);
    const spec = EXPORT_SPECS[entity as ExportEntity];
    if (!spec) {
      return NextResponse.json({ error: 'Not Found' }, { status: 404 });
    }

    const rateLimitResult = await checkRateLimit(`export:${uid}`, 20, 600);
    if (!rateLimitResult.success) {
      return NextResponse.json({ error: '요청 한도를 초과했습니다. 잠시 후 다시 시도해주세요.' }, { status: 429 });
    }

    const adminDb = getAdminDb();
    const hasPermission = await checkViewPermission(uid, company_code, spec.viewKey, adminDb, authResult.userData);
    if (!hasPermission) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const format = (searchParams.get('format') || 'csv').toLowerCase();

    const snap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection(spec.collection)
      .limit(10001)
      .get();

    const isTruncated = snap.docs.length > 10000;
    const docsToExport = isTruncated ? snap.docs.slice(0, 10000) : snap.docs;
    const docs = docsToExport.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));

    const rows = toRows(entity as ExportEntity, docs);
    const todayYmd = toKstDateString().replace(/-/g, '');
    const filename = `${entity}-${todayYmd}.${format === 'xlsx' ? 'xlsx' : 'csv'}`;

    const headers: Record<string, string> = {
      'Content-Disposition': `attachment; filename="${filename}"`,
    };
    if (isTruncated) {
      headers['X-Export-Truncated'] = '1';
    }

    if (format === 'xlsx') {
      const ExcelJS = (await import('exceljs')).default || (await import('exceljs'));
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet(entity);
      rows.forEach((row) => {
        worksheet.addRow(row);
      });
      const buffer = await workbook.xlsx.writeBuffer();
      headers['Content-Type'] = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      return new NextResponse(buffer, { status: 200, headers });
    }

    const csvContent = toCsv(rows);
    headers['Content-Type'] = 'text/csv; charset=utf-8';
    return new NextResponse(csvContent, { status: 200, headers });
  } catch (error: unknown) {
    return apiError(error, '데이터 내보내기 중 서버 오류가 발생했습니다.', 500);
  }
}
