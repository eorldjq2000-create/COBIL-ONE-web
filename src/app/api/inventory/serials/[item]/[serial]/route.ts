import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { getSerialLedgerDocRef } from '@/lib/inventory/serials/serialKey';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ item: string; serial: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { userData } = authResult;
    const company_code = userData.company_code;
    const role = userData.role || 'user';

    if (role !== 'master' && role !== 'admin') {
      const [canViewWh, canViewSales] = await Promise.all([
        checkWritePermission(authResult.uid, company_code, 'canViewWarehouse', db),
        checkWritePermission(authResult.uid, company_code, 'canViewSales', db),
      ]);
      if (!canViewWh && !canViewSales) {
        return NextResponse.json({ error: '조회 권한이 없습니다.' }, { status: 403 });
      }
    }

    const { item, serial } = await context.params;
    const decodedItem = decodeURIComponent(item || '').trim();
    const decodedSerial = decodeURIComponent(serial || '').trim();

    if (!decodedItem || !decodedSerial) {
      return NextResponse.json({ error: '품목 및 시리얼 번호가 필요합니다.' }, { status: 400 });
    }

    const docRef = getSerialLedgerDocRef(db, company_code, decodedItem, decodedSerial);
    const snap = await docRef.get();

    if (!snap.exists) {
      return NextResponse.json({ error: '시리얼 정보를 찾을 수 없습니다.' }, { status: 404 });
    }

    const serialData = snap.data();
    return NextResponse.json({
      success: true,
      serial: {
        id: snap.id,
        ...serialData,
      },
    });
  } catch (caught: unknown) {
    console.error('Error in GET /api/inventory/serials/[item]/[serial]:', caught);
    return NextResponse.json({ error: '시리얼 상세 조회 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
