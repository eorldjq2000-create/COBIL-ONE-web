import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { qmsDenied } from '@/lib/qms/qmsPermission';
import { branchScope } from '@/lib/branch/branchScope';
import { readBranchSwitch, applyBranchesParam } from '@/lib/branch/serverScope';
import { filterReportDocs } from '@/lib/qms/qmsReportBranch';
import {
  buildQmsReport,
  validateRange,
  type QmsInspectionItem,
  type QmsNcrItem,
  type QmsCapaItem,
} from '@/lib/qms/qmsReport';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const { company_code, uid } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 400 });
    }

    const denied = await qmsDenied(uid, authResult.userData, 'view');
    if (denied) return denied;

    const url = new URL(req.url);
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');

    if (!from || !to) {
      return NextResponse.json({ error: 'from 및 to 날짜는 필수 매개변수입니다.' }, { status: 400 });
    }

    const validation = validateRange(from, to);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const startIso = new Date(`${from}T00:00:00.000+09:00`).toISOString();
    const endIso = new Date(`${to}T23:59:59.999+09:00`).toISOString();

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);

    const [inspSnap, ncrSnap, capaSnap] = await Promise.all([
      companyRef
        .collection('qms_inspection_results')
        .where('inspected_at', '>=', startIso)
        .where('inspected_at', '<=', endIso)
        .orderBy('inspected_at')
        .limit(2001)
        .get(),
      companyRef
        .collection('qms_ncrs')
        .where('created_at', '>=', startIso)
        .where('created_at', '<=', endIso)
        .orderBy('created_at')
        .limit(2001)
        .get(),
      companyRef
        .collection('qms_capas')
        .where('created_at', '>=', startIso)
        .where('created_at', '<=', endIso)
        .orderBy('created_at')
        .limit(2001)
        .get(),
    ]);

    const truncatedCollections: string[] = [];
    if (inspSnap.docs.length > 2000) truncatedCollections.push('qms_inspection_results');
    if (ncrSnap.docs.length > 2000) truncatedCollections.push('qms_ncrs');
    if (capaSnap.docs.length > 2000) truncatedCollections.push('qms_capas');
    const truncated = truncatedCollections.length > 0;

    const inspections = inspSnap.docs.slice(0, 2000).map((d) => ({ id: d.id, ...d.data() })) as QmsInspectionItem[];
    const ncrs = ncrSnap.docs.slice(0, 2000).map((d) => ({ id: d.id, ...d.data() })) as QmsNcrItem[];
    const capas = capaSnap.docs.slice(0, 2000).map((d) => ({ id: d.id, ...d.data() })) as QmsCapaItem[];

    const switchOn = await readBranchSwitch(adminDb, company_code);
    const scope = branchScope(authResult.userData, switchOn);

    let effectiveScope: 'ALL' | string[] = scope;
    let finalInspections = inspections;
    let finalNcrs = ncrs;
    let finalCapas = capas;
    let unrecorded = { inspections: 0, ncrs: 0, capas: 0 };

    if (scope === 'ALL') {
      effectiveScope = applyBranchesParam('ALL', url.searchParams.get('branches'));
      if (effectiveScope !== 'ALL') {
        const inspRes = filterReportDocs(inspections, effectiveScope);
        const ncrRes = filterReportDocs(ncrs, effectiveScope);
        const capaRes = filterReportDocs(capas, effectiveScope);
        finalInspections = inspRes.kept;
        finalNcrs = ncrRes.kept;
        finalCapas = capaRes.kept;
        unrecorded = {
          inspections: inspRes.unrecorded,
          ncrs: ncrRes.unrecorded,
          capas: capaRes.unrecorded,
        };
      }
    }

    const report = buildQmsReport(
      { inspections: finalInspections, ncrs: finalNcrs, capas: finalCapas },
      { from, to }
    );

    return NextResponse.json({
      from,
      to,
      truncated,
      truncatedCollections,
      branch_scope: effectiveScope,
      unrecorded,
      ...report,
    });
  } catch (error: any) {
    return apiError(error, '품질 보고서 조회 중 서버 오류가 발생했습니다.', 500);
  }
}
