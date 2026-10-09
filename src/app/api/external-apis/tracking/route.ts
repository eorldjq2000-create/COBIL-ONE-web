import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { executeResilientApiCall } from '@/lib/external-apis/apiProxy';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { executeAutoGoodsReceipt } from '@/lib/scm/autoGoodsReceipt';
import { selectAdapter, TrackResult } from '@/lib/logistics/waybill/adapter';
import { createTaekbaeNetAdapter } from '@/lib/logistics/waybill/apiAdapter';
import { getCarrierName } from '@/lib/logistics/waybill/carriers';

export const revalidate = 900;

export interface TrackingStep {
  time: string;
  location: string;
  status: string;
  description: string;
}

export interface ParcelTrackingData {
  courierName: string;
  invoiceNo: string;
  receiverName?: string;
  itemLevel: number;
  statusText: string;
  isDelivered: boolean;
  steps: TrackingStep[];
}

function mapTrackResultToParcel(
  result: TrackResult,
  invoiceNo: string,
  rawCourier?: string | null
): ParcelTrackingData {
  const isDelivered = result.status === 'DELIVERED';
  const itemLevel = isDelivered ? 4 : result.status === 'OUT_FOR_DELIVERY' ? 3 : 2;
  const statusText = result.status_text || (isDelivered ? '배달완료' : '이동 중');
  const courierName = (rawCourier ? getCarrierName(rawCourier) : '') || rawCourier || '택배사';
  const steps: TrackingStep[] = (result.events || []).map((ev) => ({
    time: ev.time || '',
    location: ev.location || '물류센터',
    status: ev.status || '이동 중',
    description: ev.location ? `위치: ${ev.location}` : '정상 수송 중',
  }));

  return {
    courierName,
    invoiceNo,
    receiverName: '고객님',
    itemLevel,
    statusText,
    isDelivered,
    steps,
  };
}

async function validatePoQty(
  db: FirebaseFirestore.Firestore,
  comp: string,
  poId: string,
  itemId: string,
  qty: number
) {
  const poDoc = await db.doc(`Companies/${comp}/PurchaseOrders/${poId}`).get();
  if (!poDoc.exists) return { valid: false, reason: '해당 발주서를 찾을 수 없습니다.' };
  const d = poDoc.data() || {};
  let q: number | undefined;
  if (Array.isArray(d.items)) {
    const it = d.items.find((x: any) => x.item_id === itemId || x.itemId === itemId || x.id === itemId);
    if (it) q = Number(it.order_qty ?? it.orderQuantity ?? it.qty ?? it.quantity);
  }
  if (q === undefined && (d.item_id === itemId || d.itemId === itemId)) {
    q = Number(d.order_qty ?? d.orderQuantity ?? d.qty ?? d.quantity);
  }
  if (q === undefined) {
    const sub = await db.doc(`Companies/${comp}/PurchaseOrders/${poId}/Items/${itemId}`).get();
    if (sub.exists) q = Number(sub.data()?.order_qty ?? sub.data()?.qty ?? sub.data()?.quantity);
  }
  if (q !== undefined && qty > q) return { valid: false, reason: `발주 수량(${q}개)을 초과할 수 없습니다.` };
  return { valid: true };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const { uid, userData: { company_code } } = auth;
    const { searchParams } = new URL(req.url);
    const invoiceNo = searchParams.get('invoice');
    const rawCourier = searchParams.get('courier');
    const isManual = searchParams.get('manual_confirm') === 'true';
    const poId = searchParams.get('po_id');
    const itemId = searchParams.get('item_id');
    const warehouseId = searchParams.get('warehouse') || '';
    const itemName = searchParams.get('item_name') || '';

    let orderQty = 1;
    if (searchParams.has('qty')) {
      const parsed = Number(searchParams.get('qty'));
      if (!Number.isInteger(parsed) || parsed < 1) {
        return NextResponse.json({ error: '수량은 1 이상의 정수여야 합니다.' }, { status: 400 });
      }
      orderQty = parsed;
    }

    const adminDb = getAdminDb();

    if (isManual) {
      if (!poId || !itemId) return NextResponse.json({ error: '필수 파라미터가 누락되었습니다.' }, { status: 400 });
      const canManage = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb);
      if (!canManage) {
        return NextResponse.json({ error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
      }
      const check = await validatePoQty(adminDb, company_code, poId, itemId, orderQty);
      if (!check.valid) return NextResponse.json({ error: check.reason }, { status: 400 });

      const result = await executeAutoGoodsReceipt(company_code, {
        purchaseOrderId: poId, itemId, itemName: itemName || '수동 확정 품목',
        orderQuantity: orderQty, warehouseId, courierCode: rawCourier || 'MANUAL',
        invoiceNo: invoiceNo || 'MANUAL-CONFIRM', deliveryLevel: 4,
      });
      return NextResponse.json({ success: true, manuallyConfirmed: true, result });
    }

    const configSnap = await adminDb.doc('system_config/global_apis').get();
    const configData = configSnap.data();

    const rawKey =
      typeof configData?.tracking_api_key === 'string'
        ? configData.tracking_api_key
        : typeof configData?.apiKey === 'string'
        ? configData.apiKey
        : '';
    const adapter = selectAdapter(configData, createTaekbaeNetAdapter(rawKey));

    if (adapter.mode === 'manual') {
      return NextResponse.json({ success: true, manualMode: true, message: '배송조회 API 미설정' });
    }

    if (!invoiceNo || invoiceNo.trim().length < 8) {
      return NextResponse.json({ success: false, message: '유효한 운송장 번호를 입력해주세요.' }, { status: 400 });
    }
    const cleanInvoice = invoiceNo.replace(/[^0-9]/g, '');

    const result = await executeResilientApiCall<ParcelTrackingData>({
      key: `parcel-tracking-${rawCourier || 'auto'}-${cleanInvoice}`,
      ttlMs: 1000 * 60 * 15,
      minIntervalMs: 1000,
      fetchFn: async () => {
        const trackResult = await adapter.track({
          carrier_code: rawCourier || '',
          tracking_number: cleanInvoice,
        });
        return mapTrackResultToParcel(trackResult, cleanInvoice, rawCourier);
      },
      fallbackFn: () => ({
        courierName: '택배사 (Mock)', invoiceNo: cleanInvoice, receiverName: '고객님 (코빌원)',
        itemLevel: 3, statusText: '배달 출발 (Mock)', isDelivered: false,
        steps: [{ time: new Date().toISOString().slice(0, 16).replace('T', ' '), location: '옥천HUB', status: '간선상차', description: '이동 중' }],
      }),
    });

    if (result.data?.isDelivered && poId && itemId) {
      const canManage = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb);
      if (canManage) {
        const check = await validatePoQty(adminDb, company_code, poId, itemId, orderQty);
        if (check.valid) {
          await executeAutoGoodsReceipt(company_code, {
            purchaseOrderId: poId, itemId, itemName: itemName || '배송 품목',
            orderQuantity: orderQty, warehouseId, courierCode: rawCourier || 'UNKNOWN',
            invoiceNo: cleanInvoice, deliveryLevel: 4,
          });
        }
      }
    }

    return NextResponse.json(result);
  } catch (caught: unknown) {
    return apiError(caught);
  }
}
