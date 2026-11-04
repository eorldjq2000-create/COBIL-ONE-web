import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { adminDb } from '@/lib/firebaseAdmin';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { normalizeSalesOrder } from '@/lib/sales/salesAggregation';
import { readBranchSwitch, scopeAdminQuery, filterByScope, applyBranchesParam } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';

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

    const companyRef = adminDb.collection("Companies").doc(company_code);
    const searchParams = req.nextUrl?.searchParams || new URL(req.url, 'http://localhost').searchParams;
    const switchOn = await readBranchSwitch(adminDb, company_code);
    const scope = applyBranchesParam(branchScope(userProfile, switchOn), searchParams.get('branches'));
    const scoped = <T extends FirebaseFirestore.Query>(q: T): T => (scope === 'ALL' ? q : scopeAdminQuery(q, scope));

    // KST 기준 이번 달 시작 일시 계산 (UTC+9)
    const now = new Date();
    const kstOffset = 9 * 60 * 60 * 1000;
    const kstDate = new Date(now.getTime() + kstOffset);
    const startOfMonthKst = new Date(Date.UTC(kstDate.getUTCFullYear(), kstDate.getUTCMonth(), 1) - kstOffset);

    // 1. 전체 수주 건수 (SalesOrders)
    let salesCount = 0;
    try {
      const salesSnapshot = await scoped(companyRef.collection("SalesOrders")).count().get();
      salesCount = salesSnapshot.data().count;
    } catch (e) {
      console.warn("SalesOrders count failed, fallbacking to zero:", e);
    }

    // 2. 전자결재 건수 & 결재 대기 건수 (Approvals)
    let approvalCount = 0;
    let pendingApprovalsCount = 0;
    try {
      const approvalsSnapshot = await scoped(companyRef.collection("Approvals")).count().get();
      approvalCount = approvalsSnapshot.data().count;
    } catch (e) {
      console.warn("Approvals count failed:", e);
    }
    try {
      const pendingSnap = await scoped(companyRef.collection("Approvals").where("status", "==", "PENDING")).count().get();
      pendingApprovalsCount = pendingSnap.data().count;
    } catch {
      try {
        const appSnap = await companyRef.collection("Approvals").get();
        pendingApprovalsCount = appSnap.docs.filter((d: any) => {
          if (scope !== 'ALL' && filterByScope([d.data()], scope).length === 0) return false;
          return d.data().status === 'PENDING';
        }).length;
      } catch (err) {
        console.warn("Pending approvals count failed:", err);
      }
    }

    // 3. 신규 거래처 수 (Clients - 이번 달 KST 생성 기준)
    let newClientsCount = 0;
    try {
      const clientsSnap = await companyRef.collection("Clients").where("created_at", ">=", startOfMonthKst).count().get();
      newClientsCount = clientsSnap.data().count;
    } catch {
      try {
        const clientsSnap = await companyRef.collection("Clients").get();
        newClientsCount = clientsSnap.docs.filter((d: any) => {
          const ca = d.data().created_at;
          const date = ca?.toDate ? ca.toDate() : (ca ? new Date(ca) : null);
          return date && date >= startOfMonthKst;
        }).length;
      } catch (err) {
        console.warn("Clients count failed:", err);
      }
    }

    // 4. 이번 달 수주 총액, 수주 건수 및 상위 거래처 5곳 집계 (SalesOrders)
    const canViewSales = await checkViewPermission(auth.uid, company_code, 'canViewSales', adminDb, userProfile);
    let monthlySalesTotal: number | null = null;
    let monthlySalesCount = 0;
    let topClients: Array<{ clientName: string; amount: number }> | null = null;

    if (canViewSales) {
      let salesTotal = 0;
      const clientAmountMap: Record<string, number> = {};
      try {
        const soSnap = await scoped(companyRef.collection("SalesOrders")).where("created_at", ">=", startOfMonthKst).get();
        for (const doc of (soSnap.docs as any[])) {
          const data = doc.data();
          if (scope !== 'ALL' && filterByScope([data], scope).length === 0) continue;
          const normalized = normalizeSalesOrder(data);
          if (normalized.isEligible) {
            salesTotal += normalized.amount;
            monthlySalesCount += 1;
            clientAmountMap[normalized.clientName] = (clientAmountMap[normalized.clientName] || 0) + normalized.amount;
          }
        }
      } catch {
        try {
          const soSnap = await companyRef.collection("SalesOrders").get();
          for (const doc of (soSnap.docs as any[])) {
            const data = doc.data();
            if (scope !== 'ALL' && filterByScope([data], scope).length === 0) continue;
            const ca = data.created_at;
            const date = ca?.toDate ? ca.toDate() : (ca ? new Date(ca) : null);
            if (date && date >= startOfMonthKst) {
              const normalized = normalizeSalesOrder(data);
              if (normalized.isEligible) {
                salesTotal += normalized.amount;
                monthlySalesCount += 1;
                clientAmountMap[normalized.clientName] = (clientAmountMap[normalized.clientName] || 0) + normalized.amount;
              }
            }
          }
        } catch (err) {
          console.warn("Sales orders calculation failed:", err);
        }
      }
      monthlySalesTotal = salesTotal;
      topClients = Object.entries(clientAmountMap)
        .map(([clientName, amount]) => ({ clientName, amount }))
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 5);
    }

    // 5. 창고/재고 변동건
    let warehouseCount = 0;
    try {
      const inventoryTxSnapshot = await scoped(companyRef.collection("Inventory_Transactions")).count().get();
      warehouseCount = inventoryTxSnapshot.data().count;
    } catch {
      try {
        const invSnap = await scoped(companyRef.collection("inventory")).count().get();
        warehouseCount = invSnap.data().count;
      } catch (err) {
        console.warn("Inventory count failed:", err);
      }
    }

    // 6. 생산 가동률
    let productionRateStr = "0%";
    try {
      const prodCollection = companyRef.collection("ProductionOrders");
      const [allOrdersSnap, inProgressSnap] = await Promise.all([
        scoped(prodCollection).count().get(),
        scoped(prodCollection.where("status", "in", ["IN_PROGRESS", "CONFIRMED", "PLANNED"])).count().get()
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
        sales:      salesCount.toString(),
        warehouse:  warehouseCount.toString(),
        production: productionRateStr,
        approval:   approvalCount.toString(),
        new_clients: newClientsCount.toString(),
        pending_approvals: pendingApprovalsCount.toString(),
      },
      orders: {
        totalAmount: monthlySalesTotal,
        newCount: monthlySalesCount,
        newClients: newClientsCount,
        pending: pendingApprovalsCount,
        topClients,
        salesHidden: !canViewSales,
      }
    }, { status: 200 });

  } catch (error: any) {
    return apiError(error);
  }
}
