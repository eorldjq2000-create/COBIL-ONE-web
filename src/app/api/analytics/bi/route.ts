import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    // eslint-disable-next-line no-restricted-syntax -- BI 요청 페이로드 호환
    const { companyCode: company_code, action, payload } = body

    if (!company_code || !action) {
      return NextResponse.json({ error: '필수 파라미터 누락' }, { status: 400 })
    }

    const adminDb = getAdminDb()
    const companyRef = adminDb.collection('Companies').doc(company_code)

    if (action === 'DISPATCH_PURCHASE_RECOMMENDATION') {
      const { itemCode, recommendedQty, leadTimeDays } = payload
      const item_code = itemCode
      
      // 구매 담당자 발주 권장 푸시 알림 & PurchaseQueue 적재
      const poQueueRef = companyRef.collection('PurchaseRecommendationQueue').doc()
      await poQueueRef.set({
        item_code: item_code,
        recommended_qty: recommendedQty,
        lead_time_days: leadTimeDays,
        status: 'RECOMMENDED',
        created_at: new Date().toISOString(),
      })

      return NextResponse.json({
        success: true,
        message: `자재 #${item_code} (${recommendedQty} EA) 권장 구매 발주 알림이 구매팀에 푸시 디스패치되었습니다.`,
      })
    }

    return NextResponse.json({ error: 'Invalid BI Action' }, { status: 400 })
  } catch (err: any) {
    console.error('[BI Route Exception]', err)
    return NextResponse.json({ error: err.message || '서버 오류' }, { status: 500 })
  }
}
