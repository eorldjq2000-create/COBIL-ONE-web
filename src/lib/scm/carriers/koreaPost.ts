import { TrackingResult } from "./dhl";

/**
 * 국내 CJ대한통운 및 우체국 택배 Tracking API 어댑터
 */
export async function trackKoreaPostShipment(carrier: "CJ" | "EPOST", trackingNumber: string): Promise<TrackingResult> {
  const now = new Date().toISOString();
  
  return {
    carrier: carrier === "CJ" ? "CJ대한통운" : "우체국택배",
    trackingNumber,
    status: "NOT_CONNECTED",
    statusText: "국내 택배 실시간 조회가 연결되지 않았습니다. 관리자 설정에서 배송조회 키를 등록하면 조회됩니다.",
    location: "",
    updated_at: now,
  };
}
