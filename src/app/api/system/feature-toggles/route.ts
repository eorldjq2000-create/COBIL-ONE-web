import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyUser } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await verifyUser(req);
  if (auth.error || !auth.uid || !auth.userData) {
    return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status || 401 });
  }

  try {
    const docSnap = await adminDb.collection("system_config").doc("global_apis").get();
    const exists = typeof docSnap?.exists === "function" ? docSnap.exists() : Boolean(docSnap?.exists);

    if (!exists) {
      return NextResponse.json(
        {
          taxInvoiceEnabled: false,
          cardEnabled: false,
        },
        { status: 200 }
      );
    }

    const data = docSnap.data();
    return NextResponse.json(
      {
        taxInvoiceEnabled: Boolean(data?.tax_invoice_enabled),
        cardEnabled: Boolean(data?.card_enabled),
      },
      { status: 200 }
    );
  } catch (dbError: unknown) {
    console.error("[Feature Toggles] Failed to read global_apis:", dbError);
    return NextResponse.json(
      { error: "Failed to read feature toggles" },
      { status: 500 }
    );
  }
}
