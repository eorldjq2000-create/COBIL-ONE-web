import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { authorizeContract, contractError } from '../_auth';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const auth = await authorizeContract(req, 'V');
    if (auth instanceof NextResponse) return auth;

    const { id } = await Promise.resolve(context.params);
    if (!id || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
      return NextResponse.json({ error: '계약을 찾을 수 없습니다.', code: 'CONTRACT_NOT_FOUND' }, { status: 404 });
    }

    const db = getAdminDb();
    const cc = auth.company_code;
    const contractRef = db.collection('Companies').doc(cc).collection('SalesContracts').doc(id);
    const contractSnap = await contractRef.get();
    if (!contractSnap.exists) {
      return NextResponse.json({ error: '계약을 찾을 수 없습니다.', code: 'CONTRACT_NOT_FOUND' }, { status: 404 });
    }

    const switchOn = await readBranchSwitch(db, cc);
    const contractData = contractSnap.data() as Record<string, any>;
    if (!canSeeDoc(auth.userData, switchOn, contractData, auth.uid)) {
      return NextResponse.json({ error: '지점 권한이 없습니다.', code: 'CONTRACT_FORBIDDEN' }, { status: 403 });
    }

    const rawLines = Array.isArray(contractData.lines) ? contractData.lines : [];
    const uniquePriceDocIds = Array.from(
      new Set(rawLines.map((l: any) => l.price_doc_id).filter(Boolean))
    ) as string[];

    const priceDocMap = new Map<string, any>();
    if (uniquePriceDocIds.length > 0) {
      const priceDocRefs = uniquePriceDocIds.map(docId =>
        db.collection('Companies').doc(cc).collection('ClientPrices').doc(docId)
      );
      const priceSnaps = await db.getAll(...priceDocRefs);
      for (const s of priceSnaps) {
        if (s.exists) {
          priceDocMap.set(s.id, s.data());
        }
      }
    }

    const lines = rawLines.map((l: any) => {
      const pDoc = priceDocMap.get(l.price_doc_id);
      let price_status: 'OK' | 'MISSING' = 'MISSING';
      if (pDoc && Array.isArray(pDoc.periods)) {
        const hasMatch = pDoc.periods.some((p: any) =>
          p.contract_id === id && (l.price_version === undefined || p.version === l.price_version)
        );
        if (hasMatch) {
          price_status = 'OK';
        }
      }
      return {
        ...l,
        price_status,
      };
    });

    const result = {
      id,
      ...contractData,
      lines,
    };

    return NextResponse.json({ ...result, contract: result }, { status: 200 });
  } catch (error) {
    return contractError(error);
  }
}
