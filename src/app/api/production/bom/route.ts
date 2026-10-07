import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { FieldValue } from 'firebase-admin/firestore';
import { docBranchUid } from '@/lib/branch/docBranch';

interface BomMaterialInput {
  name: string;
  qty: number | string;
  unit: string;
  sku_code?: string;
}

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
    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(uid, company_code, 'canWriteProduction', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '생산/MES 쓰기 권한이 없습니다. (권한: canWriteProduction)' }, { status: 403 });
    }

    const { product_name, product_code, unit, warehouse_ids, warehouse_name, materials } = await request.json();

    if (!product_name || !Array.isArray(materials) || materials.length === 0) {
      return NextResponse.json({ error: '제품명과 최소 1개 자재를 입력해주세요.' }, { status: 400 });
    }

    if (!Array.isArray(warehouse_ids) || warehouse_ids.length === 0) {
      return NextResponse.json({ error: '창고를 1개 이상 선택해주세요.' }, { status: 400 });
    }

    for (const m of materials as BomMaterialInput[]) {
      if (m.sku_code !== undefined && m.sku_code !== null) {
        if (typeof m.sku_code !== 'string' || m.sku_code.trim().length > 64) {
          return NextResponse.json({ error: '자재 SKU 코드는 1~64자의 문자열이어야 합니다.' }, { status: 400 });
        }
      }
    }

    const bomRef = adminDb.collection('Companies').doc(company_code).collection('BOM').doc();

    await bomRef.set({
      product_name,
      product_code: product_code || '',
      unit: unit || '개',
      warehouse_ids,
      warehouse_name: warehouse_name || '',
      materials: (materials as BomMaterialInput[]).map((m) => {
        const mat: { name: string; qty: number; unit: string; sku_code?: string } = {
          name: m.name,
          qty: Number(m.qty),
          unit: m.unit
        };
        if (typeof m.sku_code === 'string' && m.sku_code.trim().length > 0) {
          mat.sku_code = m.sku_code.trim();
        }
        return mat;
      }),
      created_at: FieldValue.serverTimestamp(),
      created_by: uid,
      branch_uid: docBranchUid({ common: true })
    });

    return NextResponse.json({ success: true, id: bomRef.id, message: 'BOM이 성공적으로 등록되었습니다.' });
  } catch (error: unknown) {
    return apiError(error);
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
  const uid = authResult.uid;

  try {
    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(uid, company_code, 'canWriteProduction', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '생산/MES 쓰기 권한이 없습니다. (권한: canWriteProduction)' }, { status: 403 });
    }

    const { bomId, warehouse_ids, warehouse_name } = await request.json();

    if (!bomId || !Array.isArray(warehouse_ids) || warehouse_ids.length === 0) {
      return NextResponse.json({ error: 'BOM ID와 창고 목록이 필요합니다.' }, { status: 400 });
    }

    const bomRef = adminDb.collection('Companies').doc(company_code).collection('BOM').doc(bomId);

    await bomRef.update({
      warehouse_ids,
      warehouse_name: warehouse_name || '',
      updated_at: FieldValue.serverTimestamp()
    });

    return NextResponse.json({ success: true, message: 'BOM 창고 설정이 변경되었습니다.' });
  } catch (error: unknown) {
    return apiError(error);
  }
}
