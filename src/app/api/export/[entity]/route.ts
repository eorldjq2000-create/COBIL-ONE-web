export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkRateLimit } from '@/lib/rateLimit';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { toKstDateString } from '@/lib/kst';
import { EXPORT_SPECS, toRows, toCsv, type ExportEntity } from '@/lib/export/entityExport';
import { isIsolatedCollection } from '@/lib/branch/docBranch';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';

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

    // ponytail: 무료 읽기 하루 5만 중 최대 2만(4회×5천)을 내보내기에 배정, Blaze 전환 시 상향.
    const userRateLimit = await checkRateLimit(`export:${uid}`, 3, 600);
    if (!userRateLimit.success) {
      return NextResponse.json({ error: '요청 한도를 초과했습니다. 잠시 후 다시 시도해주세요.' }, { status: 429 });
    }

    const companyRateLimit = await checkRateLimit(`export:company:${company_code}`, 4, 86400);
    if (!companyRateLimit.success) {
      return NextResponse.json({ error: '요청 한도를 초과했습니다. 잠시 후 다시 시도해주세요.' }, { status: 429 });
    }

    const adminDb = getAdminDb();
    const hasPermission = await checkViewPermission(uid, company_code, spec.viewKey, adminDb, authResult.userData);
    if (!hasPermission) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const format = (searchParams.get('format') || 'csv').toLowerCase();

    const EXPORT_MAX = 5000;
    const FETCH_LIMIT = EXPORT_MAX + 1;

    let docs: { id: string; data: Record<string, unknown> }[] = [];
    let isTruncated = false;

    if (entity === 'items') {
      const listsSnap = await adminDb
        .collection('Companies')
        .doc(company_code)
        .collection('Inventory_Lists')
        .limit(500)
        .get();

      for (const listDoc of listsSnap.docs) {
        const listData = listDoc.data() || {};
        if (listData.is_deleted === true) {
          continue;
        }

        const remainingToFetch = FETCH_LIMIT - docs.length;
        if (remainingToFetch <= 0) {
          isTruncated = true;
          break;
        }

        const listName = (listData.list_name || listDoc.id) as string;

        const itemsSnap = await adminDb
          .collection('Companies')
          .doc(company_code)
          .collection('Lists')
          .doc(listDoc.id)
          .collection('Items')
          .limit(remainingToFetch)
          .get();

        for (const itemDoc of itemsSnap.docs) {
          if (docs.length < EXPORT_MAX) {
            docs.push({
              id: itemDoc.id,
              data: {
                ...itemDoc.data(),
                list_name: listName,
              },
            });
          } else {
            isTruncated = true;
            break;
          }
        }

        if (isTruncated) {
          break;
        }
      }
    } else {
      const snap = await adminDb
        .collection('Companies')
        .doc(company_code)
        .collection(spec.collection)
        .limit(FETCH_LIMIT)
        .get();

      if (isIsolatedCollection(spec.collection)) {
        const switchOn = await readBranchSwitch(adminDb, company_code);
        const scope = branchScope(authResult.userData, switchOn);
        if (scope === 'ALL') {
          isTruncated = snap.docs.length > EXPORT_MAX;
          const docsToExport = isTruncated ? snap.docs.slice(0, EXPORT_MAX) : snap.docs;
          docs = docsToExport.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));
        } else {
          const itemsWithBranch = snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            return { id: d.id, data, branch_uid: data?.branch_uid };
          });
          const filtered = filterByScope(itemsWithBranch, scope);
          isTruncated = filtered.length > EXPORT_MAX;
          const docsToExport = isTruncated ? filtered.slice(0, EXPORT_MAX) : filtered;
          docs = docsToExport.map((d) => ({ id: d.id, data: d.data }));
        }
      } else {
        isTruncated = snap.docs.length > EXPORT_MAX;
        const docsToExport = isTruncated ? snap.docs.slice(0, EXPORT_MAX) : snap.docs;
        docs = docsToExport.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));
      }
    }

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
