import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { FieldValue } from "firebase-admin/firestore";

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const userData = auth.userData;
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: "No company associated" }, { status: 400 });

    const adminDb = getAdminDb();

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
    return apiError(error);
  }
}
