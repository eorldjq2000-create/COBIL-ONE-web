import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from 'firebase-admin/firestore';
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";

async function verifyAuth(req: NextRequest) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new Error("Unauthorized");
  }
  const token = authHeader.split("Bearer ")[1];
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("Project ID missing");
  const decodedToken = await verifyFirebaseIdToken(token, projectId);
  
  const userDoc = await adminDb.collection("Users").doc(decodedToken.uid).get();
  return { decodedToken, userProfile: userDoc.data() };
}

export async function POST(req: NextRequest) {
  try {
    const { decodedToken, userProfile } = await verifyAuth(req);
    const body = await req.json();
    // eslint-disable-next-line no-restricted-syntax -- payload body key fallback compatibility for clients sending companyCode
    const company_code = body.company_code || body.companyCode;
    const { item, qty, orderClient, managerName } = body;

    if (!company_code || !item || !qty) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    if (userProfile?.company_code !== company_code) {
      return NextResponse.json({ success: false, error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    const docRef = adminDb.collection("Companies").doc(company_code).collection("OrderRequests").doc();
    await docRef.set({
      company_code,
      item_id: item.item_id,
      item_name: item.item_name,
      sku_code: item.sku_code || null,
      quantity: qty,
      unit: item.unit || "개",
      client_name: orderClient || null,
      manager_name: managerName || null,
      status: "PENDING",
      created_at: FieldValue.serverTimestamp(),
      created_by: decodedToken.uid || null
    });

    return NextResponse.json({ success: true, message: "Order request created successfully", id: docRef.id }, { status: 200 });
  } catch (error: any) {
    console.error("Order Request Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: error.message === "Unauthorized" ? 401 : 500 });
  }
}
