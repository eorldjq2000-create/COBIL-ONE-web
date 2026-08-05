import { NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { headers } from 'next/headers';
import { auth } from '@/lib/firebaseAdmin';

export interface ABCItem {
  itemId: string;
  itemName: string;
  totalQty: number;
  unitPrice: number;
  totalValue: number;
  cumulativeValuePct: number;
  grade: 'A' | 'B' | 'C';
}

export async function GET(req: Request) {
  try {
    const authHeader = (await headers()).get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: '인증 정보가 유효하지 않습니다.' }, { status: 401 });
    }

    const token = authHeader.split('Bearer ')[1];
    const decodedToken = await auth.verifyIdToken(token);
    const companyCode = decodedToken.company_code;

    if (!companyCode) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 403 });
    }

    // 1. SalesOrders 및 Inventory Lists 조회를 통한 (수량 x 자재 단가) 금액 산출
    const salesSnap = await db.collection('Companies').doc(companyCode).collection('SalesOrders').get();
    
    const itemMap: Record<string, { name: string; qty: number; unitPrice: number }> = {};

    salesSnap.forEach((doc) => {
      const data = doc.data();
      if (data.status !== 'CANCELED' && Array.isArray(data.items)) {
        data.items.forEach((item: any) => {
          const id = item.item_id || item.item_name || 'UNKNOWN';
          const name = item.item_name || '미등록 자재';
          const qty = Number(item.qty) || 1;
          const price = Number(item.unit_price) || (data.amount ? Number(data.amount) / (data.items.length || 1) : 0);

          if (!itemMap[id]) {
            itemMap[id] = { name, qty: 0, unitPrice: price };
          }
          itemMap[id].qty += qty;
        });
      }
    });

    // 2. Pareto 80/20 법칙 기준 산출
    const itemsList = Object.entries(itemMap).map(([id, val]) => ({
      itemId: id,
      itemName: val.name,
      totalQty: val.qty,
      unitPrice: val.unitPrice,
      totalValue: val.qty * val.unitPrice,
    }));

    itemsList.sort((a, b) => b.totalValue - a.totalValue);

    const grandTotalValue = itemsList.reduce((acc, item) => acc + item.totalValue, 0) || 1;

    let cumulativeSum = 0;
    const abcResult: ABCItem[] = itemsList.map((item) => {
      cumulativeSum += item.totalValue;
      const cumulativePct = (cumulativeSum / grandTotalValue) * 100;
      
      let grade: 'A' | 'B' | 'C' = 'C';
      if (cumulativePct <= 80) grade = 'A';
      else if (cumulativePct <= 95) grade = 'B';
      else grade = 'C';

      return {
        ...item,
        cumulativeValuePct: Math.round(cumulativePct * 10) / 10,
        grade,
      };
    });

    return NextResponse.json({ success: true, grandTotalValue, data: abcResult });
  } catch (error: any) {
    console.error('[ABC Analytics Server Error]:', error);
    // 3. API Safe Fallback 방어 구조 (500 발생 시 UI 브레이킹 방지)
    return NextResponse.json(
      { 
        error: error.message || '서버 연산 중 오류 발생', 
        grandTotalValue: 0, 
        data: [] 
      }, 
      { status: 500 }
    );
  }
}
