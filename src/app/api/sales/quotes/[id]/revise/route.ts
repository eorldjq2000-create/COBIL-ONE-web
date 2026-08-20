export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { normalizeItemIdentifier } from '@/lib/scm/itemIdentifierAdapter';

// POST /api/sales/quotes/[id]/revise - 견적서 개정판 발의 (version++)
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid, user_name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const { id: quoteId } = await params;
    const body = await req.json();
    const { items, reason = '고객사 단가 및 수량 재협의', notes } = body;

    const adminDb = getAdminDb();
    const quoteRef = adminDb.collection('Companies').doc(company_code).collection('Quotes').doc(quoteId);
    const snap = await quoteRef.get();

    if (!snap.exists) {
      return NextResponse.json({ error: '해당 견적서를 찾을 수 없습니다.' }, { status: 404 });
    }

    const currentData = snap.data()!;
    const currentVersion = Number(currentData.version || 1);
    const newVersion = currentVersion + 1;

    // 이전 상태 스냅샷 아카이빙
    const previousSnapshot = {
      version: currentVersion,
      items: currentData.items || [],
      total_amount: currentData.total_amount || 0,
      total_supply: currentData.total_supply || 0,
      total_tax: currentData.total_tax || 0,
      status: currentData.status,
      locked_at: currentData.locked_at || null,
      revised_at: new Date().toISOString(),
      revised_by: uid,
      revised_by_name: user_name || '영업담당자',
      reason,
    };

    const revisionHistory = Array.isArray(currentData.revision_history)
      ? [...currentData.revision_history, previousSnapshot]
      : [previousSnapshot];

    // 새 품목이 전달된 경우 재계산, 아니면 기존 품목 유지
    let normalizedItems = currentData.items;
    let totalSupply = currentData.total_supply;
    let totalTax = currentData.total_tax;
    let totalAmount = currentData.total_amount;

    if (items && Array.isArray(items) && items.length > 0) {
      normalizedItems = items.map((it: any) => {
        const canonical = normalizeItemIdentifier(it);
        const qty = Number(it.qty || 1);
        const unitPrice = Number(it.unitPrice || it.unit_price || 0);
        const supplyAmount = qty * unitPrice;
        const taxAmount = Math.round(supplyAmount * 0.1);
        return {
          canonicalCode: canonical.canonicalCode,
          matCode: canonical.matCode,
          skuCode: canonical.skuCode,
          itemName: canonical.itemName,
          spec: canonical.spec || '',
          unit: canonical.unit || 'EA',
          qty,
          unitPrice,
          supplyAmount,
          taxAmount,
        };
      });

      totalSupply = normalizedItems.reduce((acc: number, cur: any) => acc + cur.supplyAmount, 0);
      totalTax = normalizedItems.reduce((acc: number, cur: any) => acc + cur.taxAmount, 0);
      totalAmount = totalSupply + totalTax;
    }

    const updatedData = {
      version: newVersion,
      status: 'REVISED',
      items: normalizedItems,
      total_supply: totalSupply,
      total_tax: totalTax,
      total_amount: totalAmount,
      locked_at: null, // 새 버전 발의 시 잠금 해제되어 추가 편집 가능
      notes: notes !== undefined ? notes : (currentData.notes || ''),
      revision_history: revisionHistory,
      updated_at: new Date().toISOString(),
      last_revised_by: uid,
    };

    await quoteRef.set(updatedData, { merge: true });

    return NextResponse.json({
      success: true,
      id: quoteId,
      version: newVersion,
      quote: { id: quoteId, ...currentData, ...updatedData },
    });
  } catch (error: any) {
    return apiError(error);
  }
}
