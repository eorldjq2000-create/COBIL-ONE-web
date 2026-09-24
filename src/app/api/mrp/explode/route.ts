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

    const { targetOrderQty, targetDueDate, bomTree, productId } = await req.json();

    if (!targetOrderQty || targetOrderQty <= 0) {
      return NextResponse.json({ error: '유효한 목표 생산 수량을 입력해야 합니다.' }, { status: 400 });
    }

    let effectiveBOMTree: BOMNode[] | null = null;

    if (bomTree && Array.isArray(bomTree) && bomTree.length > 0) {
      effectiveBOMTree = bomTree;
    } else {
      const targetProductId = productId ? String(productId).trim() : '';
      if (!targetProductId) {
        return NextResponse.json({ error: 'bomTree 또는 제품 ID(productId)가 필요합니다.' }, { status: 400 });
      }

      const companyRef = db.collection('Companies').doc(userCompanyCode);
      let bomSnap = await companyRef.collection('BOM').doc(targetProductId).get();
      let bomData = bomSnap.exists ? bomSnap.data() : null;

      if (!bomData) {
        const querySnap = await companyRef.collection('BOM').where('product_id', '==', targetProductId).limit(1).get();
        if (!querySnap.empty) {
          bomData = querySnap.docs[0].data();
        } else {
          const codeSnap = await companyRef.collection('BOM').where('product_code', '==', targetProductId).limit(1).get();
          if (!codeSnap.empty) {
            bomData = codeSnap.docs[0].data();
          }
        }
      }

      if (!bomData) {
        return NextResponse.json({ error: '해당 제품의 BOM 정보를 찾을 수 없습니다.' }, { status: 400 });
      }

      const rawMaterials = bomData.materials || [];
      if (!Array.isArray(rawMaterials) || rawMaterials.length === 0) {
        return NextResponse.json({ error: '등록된 BOM 하위 자재 목록이 없습니다.' }, { status: 400 });
      }

      effectiveBOMTree = [
        {
          itemId: targetProductId,
          itemName: bomData.product_name || '완제품',
          qtyPerParent: 1,
          unitPrice: Number(bomData.price || 0),
          currentStock: Number(bomData.current_stock || 0),
          children: rawMaterials.map((m: any, idx: number) => ({
            itemId: m.raw_material_id || m.item_id || `RAW-${idx + 1}`,
            itemName: m.name || m.raw_material_name || `자재 ${idx + 1}`,
            qtyPerParent: Number(m.qty ?? m.required_quantity ?? 1),
            unitPrice: Number(m.price ?? m.unit_price ?? 0),
            currentStock: Number(m.current_stock || 0),
            safetyStock: Number(m.safety_stock || 0),
            leadTimeDays: Number(m.lead_time_days || 7),
            moq: Number(m.moq || 1),
            preferredVendorName: m.vendor_name || m.preferred_vendor_name || '협력사'
          }))
        }
      ];
    }

    if (!effectiveBOMTree || effectiveBOMTree.length === 0) {
      return NextResponse.json({ error: '유효한 BOM 구조가 없습니다.' }, { status: 400 });
    }

    // 1. MRP BOM Explosion 엔진 실행
    const { materials, hasCircularRef, totalEstimatedCost } = explodeBOM(
      effectiveBOMTree,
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
