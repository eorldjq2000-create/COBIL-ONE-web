import { NextRequest, NextResponse } from "next/server"
import { getAdminDb } from "@/lib/firebase-admin"

const TOSS_SECRET_KEY = process.env.TOSS_SECRET_KEY || "test_sk_zXLkKEypNArWmo50nX3lmeaxYG5R"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { paymentKey, orderId, amount, companyCode, userId, selectedPlan, planType, billingCycle } = body

    if (!paymentKey || !orderId || !amount || !companyCode || !userId) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
    }

    // 1. 토스페이먼츠 승인(Confirm) API 호출
    const encryptedSecretKey = Buffer.from(`${TOSS_SECRET_KEY}:`).toString("base64")
    const response = await fetch("https://api.tosspayments.com/v1/payments/confirm", {
      method: "POST",
      headers: {
        Authorization: `Basic ${encryptedSecretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        paymentKey,
        orderId,
        amount,
      }),
    })

    if (!response.ok) {
      const errorData = await response.json()
      console.error("Toss Confirm Error:", errorData)
      return NextResponse.json(
        { error: errorData.message || "결제 승인 중 오류가 발생했습니다." },
        { status: response.status }
      )
    }

    const tossData = await response.json()

    // 2. Firebase 업데이트
    let newPlanType = planType || 'BASIC'
    if (newPlanType === 'BASIC') newPlanType = 'COMPANY_5'
    if (newPlanType === 'PRO') newPlanType = 'COMPANY_10'
    if (newPlanType === 'PREMIUM') newPlanType = 'COMPANY_15'

    const now = new Date()
    const endDate = new Date()
    if (billingCycle === 'YEARLY') {
      endDate.setFullYear(endDate.getFullYear() + 1)
    } else {
      endDate.setMonth(endDate.getMonth() + 1)
    }

    const paymentRef = getAdminDb().collection("payments").doc(orderId)
    const companyRef = getAdminDb().collection("Companies").doc(companyCode)
    const userRef = getAdminDb().collection("Users").doc(userId)

    await getAdminDb().runTransaction(async (transaction) => {
      // 1. Idempotency Check (Race Condition 방어)
      const paymentSnap = await transaction.get(paymentRef)
      if (paymentSnap.exists && paymentSnap.data()?.status === "success") {
        console.warn(`[SECURITY_LOG] Idempotency active: Payment ${orderId} already processed.`)
        return; // Skip if already processed
      }

      transaction.update(companyRef, {
        maxStaff: selectedPlan,
        planType: newPlanType,
        subscriptionStatus: "ACTIVE",
        subscription_end_date: endDate.toISOString(),
        billingCycle: billingCycle || 'MONTHLY',
        updatedAt: now.toISOString()
      })

      transaction.update(userRef, {
        maxStaff: selectedPlan,
        planType: newPlanType,
        subscriptionStatus: "ACTIVE",
        subscription_status: "active",
        subscription_end_date: endDate.toISOString(),
        billingCycle: billingCycle || 'MONTHLY',
        updatedAt: now.toISOString()
      })

      transaction.set(paymentRef, {
        payment_id: paymentKey,
        order_id: orderId,
        user_id: userId,
        company_code: companyCode,
        amount: amount,
        plan_type: newPlanType,
        billing_cycle: billingCycle || 'MONTHLY',
        status: "success",
        provider: "toss",
        toss_data: tossData,
        created_at: now.toISOString()
      })
    })

    return NextResponse.json({ success: true, data: tossData })
  } catch (error: any) {
    console.error("[SECURITY_LOG] Payment confirmation error:", error)
    return NextResponse.json({ error: "Internal Server Error (Code: 500-A)" }, { status: 500 })
  }
}
