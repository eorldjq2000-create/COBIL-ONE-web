import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("Authorization") || req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const token = authHeader.split("Bearer ")[1]?.trim();
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) {
    return NextResponse.json({ error: "Project ID missing" }, { status: 500 });
  }

  try {
    await verifyFirebaseIdToken(token, projectId);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
