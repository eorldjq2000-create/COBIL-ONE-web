import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { isCompanyWideScope } from '@/utils/permissions';
import type { RankType } from '@/constants/rankWeight';
import { isHqBranch, sameBranch } from '@/lib/branch/isHqBranch';
import { readBranchSwitch, scopeAdminQuery } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import {
  summarizeReceivables,
  buildClientLedger,
  type ReceivableRecord,
} from '@/lib/sales/receivableLedger';

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const { userData } = authResult;
    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'No company associated' }, { status: 400 });
    }

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const userBranch = userData.branch || userData.branch_code || '';
    const isHeadquarters = !userBranch || isHqBranch(userBranch);
    const userRank = typeof userData.rank === 'string' ? (userData.rank as RankType) : null;
    const isCompanyWide = isMasterOrAdmin || isHeadquarters || isCompanyWideScope(userRank, userData.role);

    const adminDb = getAdminDb();
    const switchOn = await readBranchSwitch(adminDb, company_code);
    const scope = branchScope(userData, switchOn);

    const receivablesCol = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('clientReceivables');

    const query = scope === 'ALL'
      ? receivablesCol
      : scopeAdminQuery(receivablesCol, scope);

    const snapshot = await query.get();

    const validDocs: ReceivableRecord[] = [];
    snapshot.docs.forEach(docSnap => {
      const data = docSnap.data() as ReceivableRecord;
      const docItem: ReceivableRecord = { id: docSnap.id, ...data };
      if (docItem.type !== 'SALE' && docItem.type !== 'COLLECTION' && docItem.type !== 'RETURN') return;
      if (scope === 'ALL') {
        if (!isCompanyWide && docItem.branch_id && !sameBranch(docItem.branch_id, userBranch)) return;
      }
      validDocs.push(docItem);
    });

    const clients = summarizeReceivables(validDocs);

    const { searchParams } = new URL(request.url);
    const targetClientId = searchParams.get('client_id');

    const entries = targetClientId
      ? buildClientLedger(validDocs, targetClientId, 50)
      : [];

    return NextResponse.json({
      clients,
      entries,
      entriesByClient: targetClientId ? { [targetClientId]: entries } : {},
    });
  } catch (error: unknown) {
    return apiError(error, 'sales_receivables_error');
  }
}
