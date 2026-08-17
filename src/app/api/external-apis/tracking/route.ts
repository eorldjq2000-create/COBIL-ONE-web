import { NextRequest, NextResponse } from 'next/server';
import { executeResilientApiCall } from '@/lib/external-apis/apiProxy';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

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
  itemLevel: number; // 1: 접수, 2: 이동중, 3: 배달중, 4: 배달완료
  statusText: string;
  isDelivered: boolean;
  steps: TrackingStep[];
}

interface TaekbaeNetEvent {
  occurred_at?: string;
  location?: string;
  status_text?: string;
  stage?: string;
}

interface TaekbaeNetResponse {
  tracking_number?: string;
  carrier?: {
    code?: string;
    name?: string;
    detected?: boolean;
  };
  status?: {
    code?: string;
    label?: string;
    is_final?: boolean;
  };
  last_event_at?: string;
  events?: TaekbaeNetEvent[];
  as_of?: string;
}

function mapTaekbaeNetToParcelTrackingData(
  json: TaekbaeNetResponse,
  invoiceNo: string
): ParcelTrackingData {
  const isFinal = Boolean(json.status?.is_final);
  const statusCode = json.status?.code || '';
  const isDelivered = isFinal && (statusCode === 'delivered' || json.status?.label?.includes('완료') === true);

  const itemLevel = isDelivered ? 4 : statusCode === 'out_for_delivery' ? 3 : 2;

  const steps: TrackingStep[] = (json.events || []).map((event) => ({
    time: event.occurred_at || new Date().toISOString().slice(0, 16),
    location: event.location || '물류센터',
    status: event.status_text || event.stage || '이동 중',
    description: event.location ? `위치: ${event.location}` : '정상 수송 중',
  }));

  return {
    courierName: json.carrier?.name || 'taekbae.net 연동',
    invoiceNo: json.tracking_number || invoiceNo,
    receiverName: '고객님',
    itemLevel,
    statusText: json.status?.label || (isDelivered ? '배달완료' : '이동 중'),
    isDelivered,
    steps,
  };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const invoiceNo = searchParams.get('invoice');
    const rawCourier = searchParams.get('courier');
    const isManualConfirm = searchParams.get('manual_confirm') === 'true';

    const poId = searchParams.get('po_id');
    const itemId = searchParams.get('item_id');
    const company_code = searchParams.get('company_code');
    const orderQty = Number(searchParams.get('qty') || 1);
    const warehouseId = searchParams.get('warehouse') || '';

    // 4. 수동 입고확인 처리 (manual_confirm=true)
    if (isManualConfirm && poId && itemId && company_code) {
      const { executeAutoGoodsReceipt } = await import('@/lib/scm/autoGoodsReceipt');
      const receiptResult = await executeAutoGoodsReceipt(company_code, {
        purchaseOrderId: poId,
        itemId,
        itemName: searchParams.get('item_name') || '수동 확정 품목',
        orderQuantity: orderQty,
        warehouseId,
        courierCode: rawCourier || 'MANUAL',
        invoiceNo: invoiceNo || 'MANUAL-CONFIRM',
        deliveryLevel: 4,
      });

      return NextResponse.json({
        success: true,
        manuallyConfirmed: true,
        result: receiptResult,
      });
    }

    // 1. system_config/global_apis 확인 (관리자 토글)
    const { getAdminDb } = await import('@/lib/firebase-admin');
    const adminDb = getAdminDb();
    const configSnap = await adminDb.doc('system_config/global_apis').get();
    const configData = configSnap.data();

    const trackingEnabled = Boolean(configData?.tracking_enabled);
    const trackingApiKey = (configData?.tracking_api_key as string) || '';

    if (!trackingEnabled || !trackingApiKey.trim()) {
      return NextResponse.json({
        success: true,
        manualMode: true,
        message: '관리자가 배송조회 API를 아직 연결하지 않았습니다. 수동으로 조회해 주세요.',
      });
    }

    // 운송장 번호 검증
    if (!invoiceNo || invoiceNo.trim().length < 8) {
      return NextResponse.json(
        { success: false, message: '유효한 운송장 번호를 입력해주세요.' },
        { status: 400 }
      );
    }

    const cleanInvoice = invoiceNo.replace(/[^0-9]/g, '');

    // 2. taekbae.net API 호출
    const result = await executeResilientApiCall<ParcelTrackingData>({
      key: `parcel-tracking-${rawCourier || 'auto'}-${cleanInvoice}`,
      ttlMs: 1000 * 60 * 15,
      minIntervalMs: 1000,
      fetchFn: async () => {
        let apiUrl = `https://taekbae.net/v1/tracking/${cleanInvoice}?events=full`;
        if (rawCourier && rawCourier.trim()) {
          apiUrl += `&carrier=${encodeURIComponent(rawCourier.trim().toLowerCase())}`;
        }

        const res = await fetchWithTimeout(apiUrl, {
          headers: {
            Authorization: `Bearer ${trackingApiKey.trim()}`,
          },
        }, 10000);

        if (!res.ok) {
          throw new Error(`taekbae.net HTTP ${res.status}`);
        }

        const json: TaekbaeNetResponse = await res.json();
        return mapTaekbaeNetToParcelTrackingData(json, cleanInvoice);
      },
      fallbackFn: () => {
        const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
        return {
          courierName: '택배사 (Mock)',
          invoiceNo: cleanInvoice,
          receiverName: '김*원 (코빌원)',
          itemLevel: 3,
          statusText: '배달 출발 (Mock)',
          isDelivered: false,
          steps: [
            { time: nowStr, location: '옥천HUB', status: '간선상차', description: '허브터미널에서 목적지로 이동 중입니다.' },
            { time: nowStr, location: '서울강남Sub', status: '배달출발', description: '담당 택배기사가 배송을 시작했습니다.' },
          ],
        };
      },
    });

    // 3. 자동 입고 처리 (isDelivered 판정 완료 시)
    if (result.data?.isDelivered && poId && itemId && company_code) {
      const { executeAutoGoodsReceipt } = await import('@/lib/scm/autoGoodsReceipt');
      await executeAutoGoodsReceipt(company_code, {
        purchaseOrderId: poId,
        itemId,
        itemName: searchParams.get('item_name') || '배송 품목',
        orderQuantity: orderQty,
        warehouseId,
        courierCode: rawCourier || 'UNKNOWN',
        invoiceNo: cleanInvoice,
        deliveryLevel: 4,
      });
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : '서버 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
