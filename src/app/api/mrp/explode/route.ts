import { NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { headers } from 'next/headers';
import { auth } from '@/lib/firebaseAdmin';
import { explodeBOM, BOMNode } from '@/lib/mrp/bomExplosionEngine';

export async function POST(req: Request) {
  try {
    const authHeader = (await headers()).get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: '인증 헤더가 유효하지 않습니다.' }, { status: 401 });
    }

    const token = authHeader.split('Bearer ')[1];
    const decodedToken = await auth.verifyIdToken(token);
    const companyCode = decodedToken.company_code;

    if (!companyCode) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 403 });
    }

    const { targetOrderQty, bomTree } = await req.json();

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
        children: [
          { itemId: 'RAW-ALU-6061', itemName: '알루미늄 6061 원자재판', qtyPerParent: 2, unitPrice: 12000, currentStock: 50 },
          { itemId: 'BOLT-M5-20', itemName: '스테인리스 M5 볼트', qtyPerParent: 8, unitPrice: 350, currentStock: 1500 }
        ]
      },
      {
        itemId: 'ITEM-PCB-MAIN',
        itemName: '산업용 제어 메인보드',
        qtyPerParent: 1,
        unitPrice: 185000,
        currentStock: 30,
        children: [
          { itemId: 'IC-MCU-STM32', itemName: 'STM32 MCU 칩셋', qtyPerParent: 1, unitPrice: 8500, currentStock: 10 },
          { itemId: 'RES-10K-0805', itemName: 'SMD 10K 칩 저항', qtyPerParent: 15, unitPrice: 50, currentStock: 2000 }
        ]
      }
    ];

    // 1. MRP BOM Explosion 엔진 실행
    const { materials, hasCircularRef } = explodeBOM(defaultBOMTree, targetOrderQty);

    const totalEstimatedCost = materials.reduce((acc, item) => acc + item.estimatedCost, 0);

    return NextResponse.json({
      success: true,
      targetOrderQty,
      materials,
      totalEstimatedCost,
      hasCircularRef,
    });
  } catch (error: any) {
    console.error('[MRP Explosion API Error]:', error);
    return NextResponse.json(
      { error: error.message || 'MRP 전개 중 오류 발생', materials: [], totalEstimatedCost: 0 },
      { status: 500 }
    );
  }
}
