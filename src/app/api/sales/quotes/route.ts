export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { apiError } from '@/lib/apiErrorResponse';
import { normalizeItemIdentifier } from '@/lib/scm/itemIdentifierAdapter';

// GET /api/sales/quotes - 견적서 목록 조회
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const adminDb = getAdminDb();
    const snap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('Quotes')
      .orderBy('created_at', 'desc')
      .limit(100)
      .get();

    const quotes = snap.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return NextResponse.json({ success: true, quotes });
  } catch (error: any) {
    return apiError(error);
  }
}

// POST /api/sales/quotes - 신규 견적서 생성 (v1)
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid, user_name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const body = await req.json();
    const {
      customer_id = '',
      customer_name = '일반 고객사',
      items = [],
      expires_in_days = 30,
      notes = '',
    } = body;

    if (!items || items.length === 0) {
      return NextResponse.json({ error: '견적 품목이 최소 1개 이상 필요합니다.' }, { status: 400 });
    }

    const quoteNumber = await generateDocNumber({
      company_code: company_code,
      prefix: 'QT',
    });

    const normalizedItems = items.map((it: any) => {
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

    const totalSupply = normalizedItems.reduce((acc: number, cur: any) => acc + cur.supplyAmount, 0);
    const totalTax = normalizedItems.reduce((acc: number, cur: any) => acc + cur.taxAmount, 0);
    const totalAmount = totalSupply + totalTax;

    const expiresAt = new Date(Date.now() + expires_in_days * 24 * 60 * 60 * 1000).toISOString();

    const adminDb = getAdminDb();
    const quoteRef = adminDb.collection('Companies').doc(company_code).collection('Quotes').doc();

    const quoteData = {
      quote_number: quoteNumber,
      version: 1,
      status: 'DRAFT', // DRAFT | SENT | ACCEPTED | REVISED | EXPIRED | REJECTED | CONVERTED
      customer_id,
      customer_name,
      items: normalizedItems,
      total_supply: totalSupply,
      total_tax: totalTax,
      total_amount: totalAmount,
      locked_at: null,
      expires_at: expiresAt,
      notes,
      revision_history: [],
      created_by: uid,
      created_by_name: user_name || '영업담당자',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    await quoteRef.set(quoteData);

    return NextResponse.json({
      success: true,
      id: quoteRef.id,
      quote: { id: quoteRef.id, ...quoteData },
    }, { status: 201 });
  } catch (error: any) {
    return apiError(error);
  }
}
