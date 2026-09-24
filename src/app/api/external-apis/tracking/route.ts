import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { executeResilientApiCall } from '@/lib/external-apis/apiProxy';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { executeAutoGoodsReceipt } from '@/lib/scm/autoGoodsReceipt';

export const revalidate = 900;

export interface TrackingStep { time: string; location: string; status: string; description: string; }
export interface ParcelTrackingData {
  courierName: string; invoiceNo: string; receiverName?: string;
  itemLevel: number; statusText: string; isDelivered: boolean; steps: TrackingStep[];
}
interface TaekbaeNetResponse {
  tracking_number?: string; carrier?: { code?: string; name?: string; detected?: boolean };
  status?: { code?: string; label?: string; is_final?: boolean };
  events?: { occurred_at?: string; location?: string; status_text?: string; stage?: string }[];
}

function mapTaekbaeNet(json: TaekbaeNetResponse, invoiceNo: string): ParcelTrackingData {
  const isFinal = Boolean(json.status?.is_final);
  const code = json.status?.code || '';
  const isDelivered = isFinal && (code === 'delivered' || json.status?.label?.includes('완료') === true);
  const steps = (json.events || []).map((ev) => ({
    time: ev.occurred_at || new Date().toISOString().slice(0, 16),
    location: ev.location || '물류센터',
    status: ev.status_text || ev.stage || '이동 중',
    description: ev.location ? `위치: ${ev.location}` : '정상 수송 중',
  }));
  return {
    courierName: json.carrier?.name || 'taekbae.net 연동',
    invoiceNo: json.tracking_number || invoiceNo,
    receiverName: '고객님',
    itemLevel: isDelivered ? 4 : code === 'out_for_delivery' ? 3 : 2,
    statusText: json.status?.label || (isDelivered ? '배달완료' : '이동 중'),
    isDelivered,
    steps,
  };
}

async function validatePoQty(db: FirebaseFirestore.Firestore, comp: string, poId: string, itemId: string, qty: number) {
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
    if (!configData?.tracking_enabled || !configData?.tracking_api_key?.trim()) {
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
        let url = `https://taekbae.net/v1/tracking/${cleanInvoice}?events=full`;
        if (rawCourier?.trim()) url += `&carrier=${encodeURIComponent(rawCourier.trim().toLowerCase())}`;
        const res = await fetchWithTimeout(url, { headers: { Authorization: `Bearer ${configData.tracking_api_key.trim()}` } }, 10000);
        if (!res.ok) throw new Error(`taekbae.net HTTP ${res.status}`);
        return mapTaekbaeNet(await res.json(), cleanInvoice);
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
