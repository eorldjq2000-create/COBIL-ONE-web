import { NextRequest, NextResponse } from 'next/server';
import { adminDb, adminAuth } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    // 1. Bearer Token Extract & Trust Boundary
    const authHeader = req.headers.get("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const token = authHeader.split("Bearer ")[1];
    
    // Validate token and extract true identity
    const decodedToken = await adminAuth.verifyIdToken(token);
    
    // Fetch user doc directly from admin backend
    const userDoc = await adminDb.collection("Users").doc(decodedToken.uid).get();
    const userProfile = userDoc.data();
    
    const companyCode = userProfile?.company_code;
    
    if (!companyCode) {
      return NextResponse.json({ success: false, error: "유효한 회사 코드가 존재하지 않습니다." }, { status: 400 });
    }

    // 2. Fetch Actual Dashboard Stats (Using count queries)
    const companyRef = adminDb.collection("Companies").doc(companyCode);

    // Sales Orders (영업)
    const salesSnapshot = await companyRef.collection("SalesOrders")
      .where("isDeleted", "==", false) // Note: Requires compound index if used with other filters, but simple count is fine
      .count()
      .get();
      
    // Approvals (전자결재)
    const approvalsSnapshot = await companyRef.collection("Approvals")
      // .where("status", "==", "PENDING")  // Optional: only count pending
      .count()
      .get();
      
    // Warehouse (창고/재고 변동건)
    const inventoryTxSnapshot = await companyRef.collection("Inventory_Transactions")
      .count()
      .get();

    return NextResponse.json({
      success: true,
      stats: {
        finance:    "—", // TODO: Implement specific aggregations
        sales:      salesSnapshot.data().count.toString(),
        warehouse:  inventoryTxSnapshot.data().count.toString(),
        production: "—", // TODO
        scm:        "—", // TODO
        hr:         "—", // TODO
        approval:   approvalsSnapshot.data().count.toString(),
        collab:     "—", // TODO
      }
    }, { status: 200 });

  } catch (error: any) {
    console.error("Dashboard Stats Error:", error);
    return NextResponse.json({ success: false, error: "서버 내부 오류가 발생했습니다." }, { status: 500 });
  }
}
