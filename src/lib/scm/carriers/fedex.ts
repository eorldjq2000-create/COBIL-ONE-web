import { TrackingResult } from "./dhl";

/**
 * FedEx Carrier Tracking API 연동 헬퍼
 */
export async function trackFedexShipment(trackingNumber: string, apiKey?: string): Promise<TrackingResult> {
  const now = new Date().toISOString();
  if (!apiKey) {
    return {
      carrier: "FEDEX",
      trackingNumber,
      status: "NOT_CONNECTED",
      statusText: "FedEx 실시간 조회가 연결되지 않았습니다. 관리자 설정에서 FedEx API 키를 등록하면 조회됩니다.",
      location: "",
      updated_at: now,
    };
  }

  try {
    const res = await fetch("https://apis.fedex.com/track/v1/trackingnumbers", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        trackingInfo: [{ trackingNumberInfo: { trackingNumber } }]
      }),
      signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) throw new Error(`FedEx API Error: ${res.status}`);
    const data = await res.json();
    const trackDetails = data.output?.completeTrackResults?.[0]?.trackResults?.[0];

    return {
      carrier: "FEDEX",
      trackingNumber,
      status: trackDetails?.latestStatusDetail?.code === "DL" ? "DELIVERED" : "IN_TRANSIT",
      statusText: trackDetails?.latestStatusDetail?.description || "운송 중",
      location: trackDetails?.latestStatusDetail?.scanLocation?.city || "FedEx Hub",
      updated_at: now,
    };
  } catch (err: any) {
    console.warn("[FedEx Tracking Error]", err.message);
    return {
      carrier: "FEDEX",
      trackingNumber,
      status: "IN_TRANSIT",
      statusText: "배송 정보 조회 지연 (API Fallback)",
      updated_at: now,
    };
  }
}
