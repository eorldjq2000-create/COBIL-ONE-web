export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { apiError } from '@/lib/apiErrorResponse';

// POST /api/sales/quotes/convert-to-contract - 승인된 견적서를 바탕으로 계약서 초안(Draft) 자동 생성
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
      quote_id,
      customer_id,
      customer_name,
      contract_title,
      payment_terms = '월말 마감 후 30일 이내 현금 지급',
      delivery_terms = '주문일로부터 14일 이내 지정 장소 인도',
      start_date,
      end_date,
      notes = '',
    } = body;

    if (!quote_id) {
      return NextResponse.json({ error: 'quote_id는 필수입니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const quoteRef = adminDb.collection('Companies').doc(company_code).collection('Quotes').doc(quote_id);
    const snap = await quoteRef.get();

    if (!snap.exists) {
      return NextResponse.json({ error: '해당 견적서를 찾을 수 없습니다.' }, { status: 404 });
    }

    const quoteData = snap.data()!;
    const items = quoteData.items || [];
    const totalAmount = quoteData.total_amount || 0;

    const contractNumber = await generateDocNumber({
      company_code: company_code,
      prefix: 'CT',
    });

    const contractRef = adminDb.collection('Companies').doc(company_code).collection('Contracts').doc();

    const contractData = {
      contract_number: contractNumber,
      contract_title: contract_title || `[${quoteData.customer_name || customer_name}] 공급 및 납품 계약서`,
      quote_id,
      quote_number: quoteData.quote_number || '',
      quote_version: quoteData.version || 1,
      customer_id: customer_id || quoteData.customer_id || '',
      customer_name: customer_name || quoteData.customer_name || '일반 고객사',
      items,
      total_amount: totalAmount,
      status: 'DRAFT', // DRAFT | REVIEW | SIGNED | ACTIVE | EXPIRED | TERMINATED
      payment_terms,
      delivery_terms,
      start_date: start_date || new Date().toISOString().slice(0, 10),
      end_date: end_date || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      notes,
      created_by: uid,
      created_by_name: user_name || '영업담당자',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    await contractRef.set(contractData);

    // 원본 견적서 상태 업데이트
    await quoteRef.set(
      {
        status: 'ACCEPTED',
        converted_contract_id: contractRef.id,
        converted_contract_number: contractNumber,
        updated_at: new Date().toISOString(),
      },
      { merge: true }
    );

    return NextResponse.json({
      success: true,
      id: contractRef.id,
      contractNumber,
      contract: { id: contractRef.id, ...contractData },
    }, { status: 201 });
  } catch (error: any) {
    return apiError(error);
  }
}
