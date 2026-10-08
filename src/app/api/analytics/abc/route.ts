import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';

export interface ABCItem {
  itemId: string;
  itemName: string;
  totalQty: number;
  unitPrice: number;
  totalValue: number;
  cumulativeValuePct: number;
  grade: 'A' | 'B' | 'C';
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const userCompanyCode = authResult.userData.company_code;

    if (!userCompanyCode) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 401 });
    }

    const switchOn = await readBranchSwitch(db, userCompanyCode);
    const scope = branchScope(authResult.userData, switchOn);

    // 1. SalesOrders 조회를 통한 (수량 x 자재 단가) 금액 산출 (최대 1000건 안전 제한)
    const { searchParams } = new URL(req.url);
    const limitCount = Math.min(Math.max(parseInt(searchParams.get('limit') || '500', 10), 1), 1000);

    const salesSnap = await db
      .collection('Companies')
      .doc(userCompanyCode)
      .collection('SalesOrders')
      .orderBy('created_at', 'desc')
      .limit(limitCount)
      .get()
      .catch(async () => {
        return db
          .collection('Companies')
          .doc(userCompanyCode)
          .collection('SalesOrders')
          .limit(limitCount)
          .get();
      });
    
    const itemMap: Record<string, { name: string; qty: number; unitPrice: number }> = {};

    interface SalesOrderItem {
      item_id?: string;
      item_name?: string;
      qty?: number | string;
      unit_price?: number | string;
      [key: string]: unknown;
    }

    const rawList = Array.isArray(salesSnap?.docs)
      ? salesSnap.docs
      : (Array.isArray(salesSnap) ? salesSnap : (typeof (salesSnap as any)?.forEach === 'function' ? salesSnap : []));
    const rawDocs: any[] = [];
    rawList.forEach((doc: any) => {
      rawDocs.push(typeof doc?.data === 'function' ? doc.data() : doc);
    });
    const orderDocs = scope === 'ALL' ? rawDocs : filterByScope(rawDocs, scope);

    orderDocs.forEach((data: any) => {
      if (data.status !== 'CANCELED' && Array.isArray(data.items)) {
        (data.items as SalesOrderItem[]).forEach((item) => {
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
    return apiError(error);
  }
}
