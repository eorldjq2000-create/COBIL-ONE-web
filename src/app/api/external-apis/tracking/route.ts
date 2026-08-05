import { NextRequest, NextResponse } from 'next/server';
import { executeResilientApiCall } from '@/lib/external-apis/apiProxy';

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

// 공식 스마트택배 택배사 코드 맵핑 (Doc 규격 100% 매핑)
const COURIER_CODE_MAP: Record<string, string> = {
  epost: '01', // 우체국택배
  cjlogistics: '04', // CJ대한통운
  hanjin: '05', // 한진택배
  logen: '06', // 로젠택배
  lotte: '08', // 롯데택배
  ilyang: '11', // 일양로지스
  ems: '12', // EMS 국제특송
  dhl: '13', // DHL
  ups: '14', // UPS
  fedex: '21', // Fedex
  daeshin: '22', // 대신택배
  kyongdong: '23', // 경동택배
  gspostbox: '24', // GS Postbox 편의점택배
  cu: '46', // CU 편의점택배
};

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawCourier = searchParams.get('courier') || '04';
    const invoiceNo = searchParams.get('invoice');

    if (!invoiceNo || invoiceNo.trim().length < 8) {
      return NextResponse.json(
        { success: false, message: '유효한 운송장 번호를 입력해주세요.' },
        { status: 400 }
      );
    }

    const cleanInvoice = invoiceNo.replace(/[^0-9]/g, '');
    const numericCourierCode = COURIER_CODE_MAP[rawCourier.toLowerCase()] || rawCourier;

    const result = await executeResilientApiCall<ParcelTrackingData>({
      key: `parcel-tracking-${numericCourierCode}-${cleanInvoice}`,
      ttlMs: 1000 * 60 * 15, // 15분 캐싱
      minIntervalMs: 1000,
      fetchFn: async () => {
        const apiKey = process.env.SWEETTRACKER_API_KEY || process.env.DATA_GO_KR_API_KEY;
        if (!apiKey) {
          throw new Error('API Key for SweetTracker is missing.');
        }

        // 공식 스마트택배 REST API Base URL 및 파라미터 규격
        const res = await fetch(
          `https://info.sweettracker.co.kr/api/v1/trackingInfo?t_key=${encodeURIComponent(
            apiKey
          )}&t_code=${numericCourierCode}&t_invoice=${cleanInvoice}`
        );

        if (!res.ok) {
          throw new Error(`SweetTracker HTTP ${res.status}`);
        }

        const json = await res.json();
        if (json.code === '101' || json.code === '104' || json.status === false) {
          throw new Error(json.msg || '운송장 정보가 존재하지 않거나 유효하지 않습니다.');
        }

        const trackingSteps: TrackingStep[] = (json.trackingDetails || []).map((detail: {
          timeString?: string;
          where?: string;
          kind?: string;
          telno?: string;
        }) => ({
          time: detail.timeString || new Date().toISOString().slice(0, 16),
          location: detail.where || '물류 HUB',
          status: detail.kind || '이동 중',
          description: detail.telno ? `대리점: ${detail.telno}` : '정상 수송 중',
        }));

        const isComplete = json.complete === true || json.level === 6 || json.level === 5;

        return {
          courierName: json.courierName || '스마트택배 연동',
          invoiceNo: cleanInvoice,
          receiverName: json.receiverName ? `${json.receiverName[0]}*` : '고객님',
          itemLevel: isComplete ? 4 : json.level >= 3 ? 3 : 2,
          statusText: isComplete ? '배달완료' : '이동 중',
          isDelivered: isComplete,
          steps: trackingSteps,
        };
      },
      fallbackFn: () => {
        // Safe Enterprise Mock Tracking Fallback
        const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
        return {
          courierName: numericCourierCode === '04' ? 'CJ대한통운 (Mock)' : '우체국택배 (Mock)',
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

    const poId = searchParams.get('po_id');
    const itemId = searchParams.get('item_id');
    const company_code = searchParams.get('company_code');
    const orderQty = Number(searchParams.get('qty') || 1);

    if (result.data?.isDelivered && poId && itemId && company_code) {
      const { executeAutoGoodsReceipt } = await import('@/lib/scm/autoGoodsReceipt');
      await executeAutoGoodsReceipt(company_code, {
        purchaseOrderId: poId,
        itemId,
        itemName: searchParams.get('item_name') || '배송 품목',
        orderQuantity: orderQty,
        warehouseId: searchParams.get('warehouse') || 'MAIN_WAREHOUSE',
        courierCode: numericCourierCode,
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
