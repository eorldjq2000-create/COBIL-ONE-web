import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { type RankType } from '@/constants/rankWeight';
import { apiError } from '@/lib/apiErrorResponse';
import { parseShipmentIdempotencyKey } from '@/lib/logistics/shipmentIdempotency';
import { validateAndNormalizeShipmentLines } from '@/lib/logistics/shipmentLines';
import { executeShipmentInstruct } from '@/lib/logistics/shipmentInstruct';
import { normalizeLotLines, computeShipmentLotRequestHash } from '@/lib/inventory/lots/lotDto';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const { uid, userData } = authResult;
    const userCompanyCode = userData.company_code;
    const userRole = userData.role || 'user';
    const userBranch = userData.branch || '';
    const callerRank = (userData.rank as RankType) || '사원';

    if (userRole !== 'master' && userRole !== 'admin' && !(await checkWritePermission(uid, userCompanyCode, 'canManageWarehouse', db))) {
      return NextResponse.json({ error: '물류 창고 관리 권한(canManageWarehouse)이 없습니다.' }, { status: 403 });
    }

    const rawKey = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
    if (!rawKey) {
      return NextResponse.json({ error: 'Idempotency-Key 헤더는 필수입니다.' }, { status: 400 });
    }
    const { valid, key } = parseShipmentIdempotencyKey(rawKey);
    if (!valid || !key) {
      return NextResponse.json({ error: 'Idempotency-Key 형식이 올바르지 않습니다.' }, { status: 400 });
    }

    const body = await req.json();
    const { salesOrderId, warehouseId, lines, carrierName, trackingNumber, memo } = body;

    if (!warehouseId || typeof warehouseId !== 'string' || !warehouseId.trim()) {
      return NextResponse.json({ error: '출고 창고 지정(warehouseId)은 필수입니다.' }, { status: 400 });
    }
    const whSnap = await db.collection('Companies').doc(userCompanyCode).collection('Inventory_Lists').doc(warehouseId).get();
    if (!whSnap.exists || whSnap.data()?.is_deleted === true) {
      return NextResponse.json({ error: '지정된 출고 창고가 존재하지 않거나 삭제된 창고입니다.' }, { status: 400 });
    }

    if (!salesOrderId || typeof salesOrderId !== 'string' || !salesOrderId.trim()) {
      return NextResponse.json({ error: '수주 건 ID(salesOrderId)가 필요합니다.' }, { status: 400 });
    }

    const normalizedLines = validateAndNormalizeShipmentLines(lines);
    if (!normalizedLines || normalizedLines.length === 0) {
      return NextResponse.json({ error: '출하할 품목이 선택되지 않았습니다.' }, { status: 400 });
    }

    if (Array.isArray(lines)) {
      for (const line of lines) {
        if (line && typeof line === 'object' && 'lots' in line && line.lots !== undefined) {
          if (!Array.isArray(line.lots)) {
            return NextResponse.json({ error: 'lots는 배열이어야 합니다.', code: 'LOT_LINES_INVALID' }, { status: 400 });
          }
        }
      }
    }

    const lineLotMap = new Map<string, Array<{ lot_id: string; qty: number }>>();
    if (Array.isArray(lines)) {
      const normalizedLots = normalizeLotLines(lines);
      if (Array.isArray(normalizedLots.lines)) {
        for (const nl of normalizedLots.lines) {
          if (nl?.item_key && Array.isArray(nl.lots) && nl.lots.length > 0) {
            lineLotMap.set(String(nl.item_key).trim(), nl.lots);
          }
        }
      }
    }

    const linesWithLots = normalizedLines.map((l) => {
      const lots = lineLotMap.get(l.item_key);
      return lots ? { ...l, lots } : { ...l };
    });

    const requestHash = computeShipmentLotRequestHash({ salesOrderId, warehouseId, lines: linesWithLots });

    const result = await executeShipmentInstruct(db, {
      company_code: userCompanyCode,
      salesOrderId,
      warehouseId,
      lines: linesWithLots,
      key,
      requestHash,
      uid,
      userRole,
      userBranch,
      callerRank,
      carrierName,
      trackingNumber,
      memo,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    if (error instanceof LotGuardError) {
      return apiError(error);
    }
    const s = error?.status ?? error?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json({ error: error.message || '요청 처리 실패', ...(error?.code ? { code: error.code } : {}) }, { status: s });
    }
    return apiError(error, '출하 지시 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
