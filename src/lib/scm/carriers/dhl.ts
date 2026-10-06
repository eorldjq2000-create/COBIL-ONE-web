export interface TrackingResult {
  carrier: string;
  trackingNumber: string;
  status: "REGISTERED" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "DELIVERED" | "EXCEPTION" | "NOT_CONNECTED";
  statusText: string;
  location?: string;
  updated_at: string;
}

/**
 * DHL Express Tracking API 연동 헬퍼
 */
export async function trackDhlShipment(trackingNumber: string, apiKey?: string): Promise<TrackingResult> {
  const now = new Date().toISOString();
  if (!apiKey) {
    return {
      carrier: "DHL",
      trackingNumber,
      status: "NOT_CONNECTED",
      statusText: "DHL 실시간 조회가 연결되지 않았습니다. 관리자 설정에서 DHL API 키를 등록하면 조회됩니다.",
      location: "",
      updated_at: now,
    };
  }

  try {
    const res = await fetch(`https://api-eu.dhl.com/track/shipments?trackingNumber=${trackingNumber}`, {
      headers: { "DHL-API-Key": apiKey },
      signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) throw new Error(`DHL API Error: ${res.status}`);
    const data = await res.json();
    const shipment = data.shipments?.[0];
    const statusStr = shipment?.status?.status || "IN_TRANSIT";

    return {
      carrier: "DHL",
      trackingNumber,
      status: statusStr.includes("DELIVERED") ? "DELIVERED" : "IN_TRANSIT",
      statusText: shipment?.status?.description || "배송 중",
      location: shipment?.status?.location?.address?.addressLocality || "DHL Hub",
      updated_at: now,
    };
  } catch (err: any) {
    console.warn("[DHL Tracking Error]", err.message);
    return {
      carrier: "DHL",
      trackingNumber,
      status: "IN_TRANSIT",
      statusText: "배송 정보 조회 지연 (API Fallback)",
      updated_at: now,
    };
  }
}
