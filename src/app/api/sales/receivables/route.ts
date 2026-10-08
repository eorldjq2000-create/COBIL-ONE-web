import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { isCompanyWideScope } from '@/utils/permissions';
import type { RankType } from '@/constants/rankWeight';
import { isHqBranch, sameBranch } from '@/lib/branch/isHqBranch';
import { readBranchSwitch, scopeAdminQuery } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';

interface ReceivableRecord {
  id?: string;
  type?: string;
  client_id?: string | null;
  client_name?: string | null;
  client?: string | null;
  amount?: number;
  ref_type?: string;
  ref_id?: string;
  branch_id?: string;
  branch_uid?: string;
  occurred_at?: string;
  created_at?: string;
  [key: string]: unknown;
}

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

    const groups = new Map<string, {
      client_id: string | null;
      client_name: string;
      totalSales: number;
      totalCollected: number;
      totalReturned: number;
      lastActivityAt: string | null;
    }>();

    validDocs.forEach(d => {
      const rawClientId = typeof d.client_id === 'string' && d.client_id.trim() ? d.client_id.trim() : null;
      const clientName = (d.client_name || d.client || '기타').trim();
      const groupKey = rawClientId ? `id:${rawClientId}` : `name:${clientName}`;

      if (!groups.has(groupKey)) {
        groups.set(groupKey, {
          client_id: rawClientId,
          client_name: clientName,
          totalSales: 0,
          totalCollected: 0,
          totalReturned: 0,
          lastActivityAt: null,
        });
      }

      const g = groups.get(groupKey)!;
      if (clientName && clientName !== '기타') {
        g.client_name = clientName;
      }

      const rawAmount = Number(d.amount || 0);
      if (d.type === 'SALE') {
        g.totalSales += rawAmount > 0 ? rawAmount : -rawAmount;
      } else if (d.type === 'COLLECTION') {
        g.totalCollected += rawAmount < 0 ? -rawAmount : rawAmount;
      } else if (d.type === 'RETURN') {
        g.totalReturned += rawAmount < 0 ? -rawAmount : rawAmount;
      }

      const activityDate = d.occurred_at || (d.created_at ? String(d.created_at).slice(0, 10) : null);
      if (activityDate && (!g.lastActivityAt || activityDate > g.lastActivityAt)) {
        g.lastActivityAt = activityDate;
      }
    });

    const clients = Array.from(groups.values()).map(g => ({
      client_id: g.client_id,
      client_name: g.client_name,
      totalSales: g.totalSales,
      totalCollected: g.totalCollected,
      ...(g.totalReturned > 0 ? { totalReturned: g.totalReturned } : {}),
      receivable: g.totalSales - g.totalCollected - g.totalReturned,
      lastActivityAt: g.lastActivityAt,
    })).sort((a, b) => b.receivable - a.receivable);

    const { searchParams } = new URL(request.url);
    const targetClientId = searchParams.get('client_id');

    let entries: Array<{
      occurred_at: string;
      type: 'SALE' | 'COLLECTION' | 'RETURN';
      amount: number;
      ref_type: string;
      ref_id: string;
      balance: number;
    }> = [];

    if (targetClientId) {
      const targetDocs = validDocs
        .filter(d => (d.client_id && d.client_id === targetClientId))
        .sort((a, b) => {
          const dateA = a.occurred_at || (a.created_at ? String(a.created_at) : '') || '';
          const dateB = b.occurred_at || (b.created_at ? String(b.created_at) : '') || '';
          if (dateA !== dateB) return dateA.localeCompare(dateB);
          return (a.id || '').localeCompare(b.id || '');
        });

      let runningBalance = 0;
      const allEntries = targetDocs.map(d => {
        const isSale = d.type === 'SALE';
        const rawAmt = Number(d.amount || 0);
        const signedAmt = isSale ? (rawAmt > 0 ? rawAmt : -rawAmt) : (rawAmt < 0 ? rawAmt : -rawAmt);
        runningBalance += signedAmt;
        return {
          occurred_at: d.occurred_at || (d.created_at ? String(d.created_at).slice(0, 10) : ''),
          type: d.type as 'SALE' | 'COLLECTION' | 'RETURN',
          amount: signedAmt,
          ref_type: d.ref_type || (isSale ? 'SHIPMENT' : (d.type === 'RETURN' ? 'SALES_RETURN' : 'COLLECTION')),
          ref_id: d.ref_id || d.id || '',
          balance: runningBalance,
        };
      });

      entries = allEntries.slice(-50);
    }

    return NextResponse.json({
      clients,
      entries,
      entriesByClient: targetClientId ? { [targetClientId]: entries } : {},
    });
  } catch (error: unknown) {
    return apiError(error, 'sales_receivables_error');
  }
}
