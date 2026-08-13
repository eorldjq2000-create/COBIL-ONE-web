import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { FieldValue } from "firebase-admin/firestore";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const token = authHeader.split("Bearer ")[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }
    const uid = decodedToken.uid;
    const adminDb = getAdminDb();
    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const userData = userDoc.data()!;
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: "No company associated" }, { status: 400 });

    const body = await request.json();
    const { orderId, approve } = body;
    
    if (!orderId) return NextResponse.json({ error: "Missing order ID" }, { status: 400 });

    const orderRef = adminDb.collection("Companies").doc(company_code).collection("Orders").doc(orderId);
    
    await orderRef.update({
      status: approve ? 'APPROVED' : 'REJECTED',
      approved_at: new Date()
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("[SECURITY_LOG] Order Approval Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
