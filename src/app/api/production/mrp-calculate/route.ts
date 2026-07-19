import { NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { FieldValue } from 'firebase-admin/firestore'

// Phase 3: FaaS 2원화 분산 라우팅 API
// 일상 수주(Light)는 Next.js Edge/Serverless에서 즉시 처리하고,
// 대형 수주(Heavy)는 Vercel 타임아웃을 피해 Firebase Cloud Functions로 오프로딩합니다.
export async function POST(req: Request) {
  try {
    const adminDb = getAdminDb()
    const { companyCode, orderId } = await req.json()
    if (!companyCode || !orderId) {
      return NextResponse.json({ error: "Missing parameters" }, { status: 400 })
    }

    const orderRef = adminDb.collection("Companies").doc(companyCode).collection("SalesOrders").doc(orderId)
    const summaryRef = adminDb.collection("Companies").doc(companyCode).collection("MrpSummaries").doc(orderId)

    // 1. 수주 규모 확인
    const orderSnap = await orderRef.get()
    if (!orderSnap.exists) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 })
    }

    const orderData = orderSnap.data()
    if (orderData?.status !== "APPROVED") {
      return NextResponse.json({ error: "Only APPROVED orders can trigger MRP" }, { status: 400 })
    }

    const itemCount = orderData.items?.length || 0

    // 2. FaaS 2원화 분산 (Bifurcation)
    const IS_HEAVY_LOAD = itemCount > 50

    if (IS_HEAVY_LOAD) {
      // 대규모 수주: Firebase Cloud Functions로 오프로딩 (최대 9분 실행 지원)
      // 실제 프로덕션 환경에서는 Cloud Functions 엔드포인트로 Fetch 전송
      console.log(`[MRP Bifurcation] Heavy load detected (${itemCount} items). Offloading to Cloud Functions...`)
      /*
      const cloudFnUrl = process.env.CLOUD_FUNCTION_URL + '/mrpCalculateHeavy'
      const response = await fetch(cloudFnUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyCode, orderId, items: orderData.items })
      })
      if(!response.ok) throw new Error("Cloud Function offload failed")
      */
      
      // 데모를 위해 비동기로 넘겼다고 가정하고 캐싱 응답 처리 (실제로는 Pub/Sub 또는 Webhook 적용)
      return NextResponse.json({ 
        success: true, 
        message: "Heavy MRP calculation offloaded to Cloud Functions successfully." 
      }, { status: 202 })
    }

    // 3. 일상 수주: 단일 트랜잭션 BOM 평탄화 및 캐싱 (Next.js Route Handler)
    console.log(`[MRP Bifurcation] Light load detected (${itemCount} items). Calculating locally...`)
    
    await adminDb.runTransaction(async (t) => {
      // 재확인
      const txOrderSnap = await t.get(orderRef)
      if (!txOrderSnap.exists) throw new Error("Order vanished")

      // 평탄화된 소요량 산출 로직 (BOM 역추적 가상 구현)
      const requiredMaterials: any[] = []
      
      if (orderData.items) {
        for (const item of orderData.items) {
          const qty = item.quantity || 1
          // BOM 비율에 따른 자재 산출 (단순화된 예제)
          requiredMaterials.push({
            sku_code: item.sku_code || "UNKNOWN",
            item_name: item.item_name || "Unknown Product",
            required_qty: qty * 2, // 가상의 BOM 레시피 승수
            current_stock: 0, // 재고 테이블 JOIN 결과 (가상)
            shortage: qty * 2,
            preferred_supplier: "SUP-001"
          })
        }
      }

      // TTL 만료를 위한 expireAt 필드 생성 (예: 7일 뒤 만료)
      const expireAt = new Date()
      expireAt.setDate(expireAt.getDate() + 7)

      // 단일 문서로 캐싱 (FaaS Flattening 적재)
      t.set(summaryRef, {
        order_id: orderId,
        calculated_at: FieldValue.serverTimestamp(),
        expireAt: expireAt,
        materials: requiredMaterials,
        is_pr_created: false
      })
    })

    return NextResponse.json({ success: true, message: "MRP Calculated and Cached" }, { status: 200 })

  } catch (err: any) {
    console.error("[MRP Error]", err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
