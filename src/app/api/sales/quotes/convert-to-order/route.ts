export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { checkCustomerCreditLimit } from '@/lib/sales/creditLimitGuard';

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
      items = [], // [{ matCode, itemName, unitPrice, qty, estimatedCost }]
      notes = '',
    } = body;

    if (!items || items.length === 0) {
      return NextResponse.json({ error: '수주 전환할 품목 목록이 비어 있습니다.' }, { status: 400 });
    }

    // 1. 총 수주 금액 및 총 원가, 예상 마진율(%) 계산
    let totalSalesAmount = 0;
    let totalEstimatedCost = 0;

    for (const item of items) {
      const lineTotal = Number(item.unitPrice || 0) * Number(item.qty || 1);
      const lineCost = Number(item.estimatedCost || (item.unitPrice * 0.7)) * Number(item.qty || 1);
      totalSalesAmount += lineTotal;
      totalEstimatedCost += lineCost;
    }

    const estimatedGrossProfit = totalSalesAmount - totalEstimatedCost;
    const profitMarginPercent = totalSalesAmount > 0
      ? Math.round((estimatedGrossProfit / totalSalesAmount) * 100 * 10) / 10
      : 0;

    // 2. 신용 한도 검증 가드 (Credit Limit Check)
    if (customer_id) {
      const creditCheck = await checkCustomerCreditLimit({
        company_code: company_code,
        customerId: customer_id,
        orderAmount: totalSalesAmount,
      });

      if (!creditCheck.allowed) {
        return NextResponse.json(
          {
            error: '신용 한도 초과로 수주 전환이 제한되었습니다.',
            creditCheck,
          },
          { status: 400 }
        );
      }
    }

    const adminDb = getAdminDb();

    // 3. 원자적 SO 채번 및 수주 문서 생성
    const orderNumber = await generateDocNumber({
      company_code: company_code,
      prefix: 'SO',
    });

    const orderRef = adminDb.collection('Companies').doc(company_code).collection('SalesOrders').doc();

    const orderData = {
      order_number: orderNumber,
      quote_id: quote_id || '',
      customer_id: customer_id || '',
      customer_name: customer_name || '일반 고객사',
      items,
      total_amount: totalSalesAmount,
      total_cost: totalEstimatedCost,
      gross_profit: estimatedGrossProfit,
      margin_percent: profitMarginPercent,
      status: 'CONFIRMED', // CONFIRMED -> PRODUCTION_REQUESTED -> SHIPPED -> COMPLETED
      notes,
      created_by: uid,
      created_by_name: user_name || '영업담당자',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    await orderRef.set(orderData);

    // 4. 견적서가 있는 경우 원본 견적서 상태를 'CONVERTED'로 갱신
    if (quote_id) {
      const quoteRef = adminDb.collection('Companies').doc(company_code).collection('Quotes').doc(quote_id);
      await quoteRef.set(
        {
          status: 'CONVERTED',
          converted_order_id: orderRef.id,
          converted_order_number: orderNumber,
          updated_at: new Date().toISOString(),
        },
        { merge: true }
      );
    }

    return NextResponse.json({
      success: true,
      id: orderRef.id,
      orderNumber,
      marginAnalysis: {
        totalSalesAmount,
        totalEstimatedCost,
        estimatedGrossProfit,
        profitMarginPercent,
      },
      order: { id: orderRef.id, ...orderData },
    }, { status: 201 });
  } catch (error: any) {
    console.error('[Convert Quote to Order Error]', error);
    return NextResponse.json({ error: error.message || '서버 오류' }, { status: 500 });
  }
}
