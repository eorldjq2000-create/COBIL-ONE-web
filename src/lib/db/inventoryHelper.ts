import { getAdminDb } from "@/lib/firebase-admin";

/**
 * 실시간 동기식 3방향 Join 연산을 폐기하고, 
 * 비동기 Write-Behind 방식으로 사전 업데이트된 단일 통합 재고 캐시 원장만을 
 * 5ms 이하 초고속 단독 조회하여 병목을 방지합니다.
 */
export async function getUnifiedStockAmount(company_code: string, productId: string): Promise<number> {
  const adminDb = getAdminDb();
  
  try {
    const cacheRef = adminDb.collection("Companies")
      .doc(company_code)
      .collection("InventoryCache")
      .doc(productId);
      
    const snap = await cacheRef.get();
    if (snap.exists) {
      return Number(snap.data()?.cached_qty || 0);
    }
    return 0;
  } catch (error) {
    console.error("[SCM Unified Stock View Failure] Caching ledger read failed: ", error);
    return 0;
  }
}
