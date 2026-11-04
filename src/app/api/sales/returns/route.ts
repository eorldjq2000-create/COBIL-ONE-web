import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { isHqBranch, sameBranch } from '@/lib/branch/isHqBranch';
import { RankWeight, type RankType } from '@/constants/rankWeight';
import { apiError } from '@/lib/apiErrorResponse';
import { createSalesReturnError } from '@/services/sales/returnAmounts';
import { computeRequestHash, validateReturnDate } from '@/services/sales/returnDate';
import { processSalesReturn } from '@/services/sales/salesReturn';
import { readBranchSwitch, scopeAdminQuery } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { applyReturnSerialsInTx } from '@/services/inventory/serials/returnSerials';

const VALID_REASONS = ['DAMAGED', 'WRONG_ITEM', 'CHANGE_OF_MIND', 'DEFECT', 'OTHER'];
const IDEMPOTENCY_REGEX = /^[A-Za-z0-9_-]{8,64}$/;

function validateReturnBody(body: any) {
  if (!body || typeof body !== 'object') throw createSalesReturnError('요청 본문이 올바르지 않습니다.', 400, 'INVALID_INPUT');
  const allowed = ['shipmentId', 'reason_code', 'memo', 'restock', 'items', 'returned_at'];
  for (const k of Object.keys(body)) {
    if (!allowed.includes(k)) throw createSalesReturnError(`알 수 없는 필드입니다: ${k}`, 400, 'INVALID_INPUT');
  }
  const { shipmentId, reason_code, memo, restock, items, returned_at } = body;
  if (!shipmentId || typeof shipmentId !== 'string' || shipmentId.trim().length === 0 || shipmentId.length > 128) {
    throw createSalesReturnError('shipmentId는 1~128자 문자열이어야 합니다.', 400, 'INVALID_INPUT');
  }
  if (!VALID_REASONS.includes(reason_code)) throw createSalesReturnError('유효하지 않은 반품 사유입니다.', 400, 'INVALID_INPUT');
  if (typeof restock !== 'boolean') throw createSalesReturnError('restock은 불리언이어야 합니다.', 400, 'INVALID_INPUT');
  const memoStr = typeof memo === 'string' ? memo.trim() : '';
  if (memoStr.length > 500) throw createSalesReturnError('메모는 500자 이하여야 합니다.', 400, 'INVALID_INPUT');
  if (reason_code === 'OTHER' && memoStr.length === 0) throw createSalesReturnError('사유가 기타인 경우 메모는 필수입니다.', 400, 'INVALID_INPUT');

  let validatedReturnedAt: string | undefined;
  if (returned_at !== undefined && returned_at !== null) {
    validatedReturnedAt = validateReturnDate(returned_at);
  }

  if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
    throw createSalesReturnError('items는 1~100개의 배열이어야 합니다.', 400, 'INVALID_INPUT');
  }
  const seenIds = new Set<string>();
  for (const it of items) {
    if (!it || typeof it !== 'object') throw createSalesReturnError('품목 형식이 올바르지 않습니다.', 400, 'INVALID_INPUT');
    const id = String(it.item_id || '').trim();
    if (!id || id.length > 128) throw createSalesReturnError('item_id는 1~128자여야 합니다.', 400, 'INVALID_INPUT');
    if (seenIds.has(id)) throw createSalesReturnError(`중복된 품목입니다: ${id}`, 400, 'INVALID_INPUT');
    seenIds.add(id);
    const qty = Number(it.qty);
    if (!Number.isInteger(qty) || qty < 1) throw createSalesReturnError('반품 수량은 1 이상의 정수여야 합니다.', 400, 'INVALID_INPUT');
  }
  return {
    shipmentId: shipmentId.trim(), reason_code, memo: memoStr, restock,
    ...(validatedReturnedAt ? { returned_at: validatedReturnedAt } : {}),
    items: items.map((i: any) => ({
      item_id: String(i.item_id).trim(), qty: Number(i.qty),
      ...(Array.isArray(i.serials) ? { serials: i.serials.map(String) } : {}),
    })),
  };
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData) return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    const { company_code, role = 'user', branch = '', rank = '사원', user_name = '담당자' } = auth.userData;
    const uid = auth.uid;

    const idempKey = req.headers.get('Idempotency-Key') || req.headers.get('idempotency-key') || '';
    if (!idempKey || !IDEMPOTENCY_REGEX.test(idempKey)) {
      return NextResponse.json({ error: 'Idempotency-Key 헤더는 8~64자의 영숫자·하이픈·언더스코어여야 합니다.', code: 'IDEMPOTENCY_KEY_REQUIRED' }, { status: 400 });
    }

    const isMasterOrAdmin = role === 'master' || role === 'admin';
    if (!isMasterOrAdmin) {
      const canWrite = await checkWritePermission(uid, company_code, 'canWriteSales', db);
      if (!canWrite) return NextResponse.json({ error: '영업 쓰기 권한(canWriteSales)이 없습니다.' }, { status: 403 });
    }

    const rawBody = await req.json();
    const validated = validateReturnBody(rawBody);

    if (validated.restock && !isMasterOrAdmin) {
      const canWh = await checkWritePermission(uid, company_code, 'canManageWarehouse', db);
      if (!canWh) return NextResponse.json({ error: '재입고를 처리하려면 물류 창고 관리 권한(canManageWarehouse)이 필요합니다.' }, { status: 403 });
    }

    const requestHash = computeRequestHash(validated);
    const result = await processSalesReturn({
      company_code, uid, userName: user_name, userRole: role,
      userBranch: branch, userRank: rank, idempotencyKey: idempKey, requestHash, payload: validated,
    });

    const hasSerials = validated.items.some((i: any) => Array.isArray(i.serials) && i.serials.length > 0);
    if (!result.idempotent && hasSerials && typeof db.runTransaction === 'function') {
      await db.runTransaction(async (tx: any) => {
        await applyReturnSerialsInTx(
          tx, db, company_code,
          validated.items.map((i: any) => ({
            item_id: i.item_id, serials: i.serials,
            list_id: (result as any).warehouse_id,
          })),
          validated.restock,
          { returnId: result.returnId, shipmentId: validated.shipmentId, uid, reasonCode: validated.reason_code }
        );
      });
    }

    const status = result.idempotent ? 200 : 201;
    return NextResponse.json({ success: true, ...result }, { status });
  } catch (error: any) {
    const status = error?.status ?? error?.statusCode;
    if (typeof status === 'number' && Number.isInteger(status) && status >= 400 && status < 500) {
      return NextResponse.json({ error: error.message || '요청 처리 실패', code: error.code || 'ERROR' }, { status });
    }
    return apiError(error);
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData) return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    const { company_code, role = 'user', branch = '', rank = '사원' } = auth.userData;
    const isMasterOrAdmin = role === 'master' || role === 'admin';

    if (!isMasterOrAdmin) {
      const [canView, canWrite] = await Promise.all([
        checkWritePermission(auth.uid, company_code, 'canViewSales', db),
        checkWritePermission(auth.uid, company_code, 'canWriteSales', db),
      ]);
      if (!canView && !canWrite) return NextResponse.json({ error: '영업 열람 권한이 없습니다.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const shipmentId = (searchParams.get('shipmentId') || '').trim();
    if (!shipmentId) return NextResponse.json({ error: 'shipmentId 파라미터가 필요합니다.' }, { status: 400 });

    const switchOn = await readBranchSwitch(db, company_code);
    const scope = branchScope(auth.userData, switchOn);

    const returnsCol = db.collection('Companies').doc(company_code).collection('SalesReturns');
    const baseQuery = returnsCol.where('shipment_id', '==', shipmentId);
    const query = scope === 'ALL' ? baseQuery : scopeAdminQuery(baseQuery, scope);

    const snap = await query.get().catch(async () => {
      if (scope !== 'ALL') return scopeAdminQuery(returnsCol, scope).get();
      return baseQuery.get();
    });

    const isHQ = isHqBranch(branch);
    const callerRank = (rank as RankType) || '사원';
    const isDirectorPlus = isMasterOrAdmin || callerRank === '대표' || (isHQ && (callerRank === '이사' || (RankWeight[callerRank] ?? 0) >= 90));

    const docs = snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
    if (scope === 'ALL') {
      for (const d of docs) {
        if (d.branch_id && !sameBranch(branch, d.branch_id) && !isDirectorPlus) {
          return NextResponse.json({ error: '타 지점 반품 이력에 대한 조회 권한이 없습니다.' }, { status: 403 });
        }
      }
    }

    docs.sort((a: any, b: any) => {
      const getMs = (val: any) => {
        if (!val) return 0;
        if (typeof val.toMillis === 'function') return val.toMillis();
        if (typeof val.toDate === 'function') return val.toDate().getTime();
        return new Date(val).getTime() || 0;
      };
      return getMs(b.created_at) - getMs(a.created_at);
    });

    const items = docs.slice(0, 50).map((d: any) => {
      let isoDate = new Date().toISOString();
      if (d.created_at) {
        if (typeof d.created_at.toDate === 'function') isoDate = d.created_at.toDate().toISOString();
        else if (typeof d.created_at.toMillis === 'function') isoDate = new Date(d.created_at.toMillis()).toISOString();
        else if (d.created_at instanceof Date) isoDate = d.created_at.toISOString();
        else if (typeof d.created_at === 'string') isoDate = d.created_at;
      }
      return {
        returnId: d.return_id || d.id, returnNo: d.return_no, created_at: isoDate,
        returned_at: d.returned_at || (d.created_at ? String(d.created_at).slice(0, 10) : ''),
        reason_code: d.reason_code, restock: d.restock, items: d.items || [],
        supply_amount: d.supply_amount, vat: d.vat, total_amount: d.total_amount, memo: d.memo || '',
      };
    });

    return NextResponse.json({ success: true, items });
  } catch (error: any) {
    return apiError(error);
  }
}
