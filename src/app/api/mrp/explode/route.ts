import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { explodeBOM, BOMNode } from '@/lib/mrp/bomExplosionEngine';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const userCompanyCode = authResult.userData.company_code;

    if (!userCompanyCode) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 403 });
    }

    const { targetOrderQty, targetDueDate, bomTree } = await req.json();

    if (!targetOrderQty || targetOrderQty <= 0) {
      return NextResponse.json({ error: '유효한 목표 생산 수량을 입력해야 합니다.' }, { status: 400 });
    }

    // 기본 가상 BOM 트리가 전달되지 않은 경우 폴백 구조 생성
    const defaultBOMTree: BOMNode[] = bomTree || [
      {
        itemId: 'ITEM-FRAME-01',
        itemName: '메인 프레임 하우징',
        qtyPerParent: 1,
        unitPrice: 45000,
        currentStock: 120,
        safetyStock: 30,
        inFlightQty: 50,
        leadTimeDays: 7,
        moq: 50,
        packSize: 10,
        preferredVendorName: '(주)한국알루미늄',
        children: [
          { itemId: 'RAW-ALU-6061', itemName: '알루미늄 6061 원자재판', qtyPerParent: 2, unitPrice: 12000, currentStock: 50, safetyStock: 20, leadTimeDays: 5, moq: 100, packSize: 50, preferredVendorName: '(주)한일금속' },
          { itemId: 'BOLT-M5-20', itemName: '스테인리스 M5 볼트', qtyPerParent: 8, unitPrice: 350, currentStock: 1500, safetyStock: 500, leadTimeDays: 2, moq: 500, packSize: 500, preferredVendorName: '(주)정밀볼트' }
        ]
      },
      {
        itemId: 'ITEM-PCB-MAIN',
        itemName: '산업용 제어 메인보드',
        qtyPerParent: 1,
        unitPrice: 185000,
        currentStock: 30,
        safetyStock: 15,
        inFlightQty: 20,
        leadTimeDays: 14,
        moq: 20,
        packSize: 5,
        preferredVendorName: '(주)동양전자',
        children: [
          { itemId: 'IC-MCU-STM32', itemName: 'STM32 MCU 칩셋', qtyPerParent: 1, unitPrice: 8500, currentStock: 10, safetyStock: 50, leadTimeDays: 21, moq: 100, packSize: 100, preferredVendorName: '한국ST전자' },
          { itemId: 'RES-10K-0805', itemName: 'SMD 10K 칩 저항', qtyPerParent: 15, unitPrice: 50, currentStock: 2000, safetyStock: 1000, leadTimeDays: 3, moq: 1000, packSize: 1000, preferredVendorName: '(주)삼화전기' }
        ]
      }
    ];

    // 1. MRP BOM Explosion 엔진 실행
    const { materials, hasCircularRef, totalEstimatedCost } = explodeBOM(
      defaultBOMTree,
      targetOrderQty,
      targetDueDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
    );

    return NextResponse.json({
      success: true,
      targetOrderQty,
      targetDueDate: targetDueDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      materials,
      totalEstimatedCost,
      hasCircularRef
    });
  } catch (error: any) {
    return apiError(error);
  }
}
