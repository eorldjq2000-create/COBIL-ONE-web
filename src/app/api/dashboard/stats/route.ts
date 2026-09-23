import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { adminDb } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    
    const userProfile = auth.userData;
    const company_code = userProfile?.company_code;
    
    if (!company_code) {
      return NextResponse.json({ success: false, error: "유효한 회사 코드가 존재하지 않습니다." }, { status: 400 });
    }

    // 2. Fetch Actual Dashboard Stats (Using count queries with individual try-catch safeguards)
    const companyRef = adminDb.collection("Companies").doc(company_code);

    // Sales Orders (영업)
    let salesCount = 0;
    try {
      const salesSnapshot = await companyRef.collection("SalesOrders").count().get();
      salesCount = salesSnapshot.data().count;
    } catch (e) {
      console.warn("SalesOrders count failed, fallbacking to zero:", e);
    }

    // Approvals (전자결재)
    let approvalCount = 0;
    try {
      const approvalsSnapshot = await companyRef.collection("Approvals").count().get();
      approvalCount = approvalsSnapshot.data().count;
    } catch (e) {
      console.warn("Approvals count failed:", e);
    }

    // Warehouse (창고/재고 변동건)
    let warehouseCount = 0;
    try {
      const inventoryTxSnapshot = await companyRef.collection("Inventory_Transactions").count().get();
      warehouseCount = inventoryTxSnapshot.data().count;
    } catch (e) {
      try {
        const invSnap = await companyRef.collection("inventory").count().get();
        warehouseCount = invSnap.data().count;
      } catch (err) {
        console.warn("Inventory count failed:", err);
      }
    }

    // Production (생산 가동률 - Division by Zero 방어 적용)
    let productionRateStr = "0%";
    try {
      const prodCollection = companyRef.collection("ProductionOrders");
      const [allOrdersSnap, inProgressSnap] = await Promise.all([
        prodCollection.count().get(),
        prodCollection.where("status", "in", ["IN_PROGRESS", "CONFIRMED", "PLANNED"]).count().get()
      ]);
      const totalOrders = allOrdersSnap.data().count;
      const inProgressOrders = inProgressSnap.data().count;
      const rate = totalOrders > 0 ? Math.round((inProgressOrders / totalOrders) * 100) : 0;
      productionRateStr = `${rate}%`;
    } catch (e) {
      console.warn("Production rate count failed:", e);
    }

    return NextResponse.json({
      success: true,
      stats: {
        finance:    "0",
        sales:      salesCount.toString(),
        warehouse:  warehouseCount.toString(),
        production: productionRateStr,
        scm:        "0",
        hr:         "0",
        approval:   approvalCount.toString(),
        collab:     "0",
      }
    }, { status: 200 });

  } catch (error: any) {
    return apiError(error);
  }
}
