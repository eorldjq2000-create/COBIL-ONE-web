import { NextRequest, NextResponse } from "next/server";
import { trackDhlShipment } from "@/lib/scm/carriers/dhl";
import { trackFedexShipment } from "@/lib/scm/carriers/fedex";
import { trackKoreaPostShipment } from "@/lib/scm/carriers/koreaPost";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const carrier = searchParams.get("carrier") || "CJ";
    const trackingNumber = searchParams.get("tracking_number");

    if (!trackingNumber) {
      return NextResponse.json({ error: "tracking_number is required" }, { status: 400 });
    }

    let result;
    if (carrier.toUpperCase() === "DHL") {
      result = await trackDhlShipment(trackingNumber, process.env.DHL_API_KEY);
    } else if (carrier.toUpperCase() === "FEDEX") {
      result = await trackFedexShipment(trackingNumber, process.env.FEDEX_API_KEY);
    } else {
      result = await trackKoreaPostShipment(carrier as "CJ" | "EPOST", trackingNumber);
    }

    return NextResponse.json({ success: true, tracking: result });
  } catch (error: any) {
    return NextResponse.json({ error: "Failed to track shipment: " + error.message }, { status: 500 });
  }
}
