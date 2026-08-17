import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
  }

  const company_code = authResult.userData.company_code;
  const uid = authResult.uid;

  try {
    const { product_name, product_code, unit, warehouse_ids, warehouse_name, materials } = await request.json();

    if (!product_name || !Array.isArray(materials) || materials.length === 0) {
      return NextResponse.json({ error: '제품명과 최소 1개 자재를 입력해주세요.' }, { status: 400 });
    }

    if (!Array.isArray(warehouse_ids) || warehouse_ids.length === 0) {
      return NextResponse.json({ error: '창고를 1개 이상 선택해주세요.' }, { status: 400 });
    }

    interface BomMaterialInput {
      name: string;
      qty: number | string;
      unit: string;
    }

    const adminDb = getAdminDb();
    const bomRef = adminDb.collection('Companies').doc(company_code).collection('BOM').doc();

    await bomRef.set({
      product_name,
      product_code: product_code || '',
      unit: unit || '개',
      warehouse_ids,
      warehouse_name: warehouse_name || '',
      materials: (materials as BomMaterialInput[]).map((m) => ({
        name: m.name,
        qty: Number(m.qty),
        unit: m.unit
      })),
      created_at: FieldValue.serverTimestamp(),
      created_by: uid
    });

    return NextResponse.json({ success: true, id: bomRef.id, message: 'BOM이 성공적으로 등록되었습니다.' });
  } catch (error: any) {
    console.error('[API /api/production/bom POST Error]', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
  }

  const company_code = authResult.userData.company_code;

  try {
    const { bomId, warehouse_ids, warehouse_name } = await request.json();

    if (!bomId || !Array.isArray(warehouse_ids) || warehouse_ids.length === 0) {
      return NextResponse.json({ error: 'BOM ID와 창고 목록이 필요합니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const bomRef = adminDb.collection('Companies').doc(company_code).collection('BOM').doc(bomId);

    await bomRef.update({
      warehouse_ids,
      warehouse_name: warehouse_name || '',
      updated_at: FieldValue.serverTimestamp()
    });

    return NextResponse.json({ success: true, message: 'BOM 창고 설정이 변경되었습니다.' });
  } catch (error: any) {
    console.error('[API /api/production/bom PUT Error]', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
