import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { verifyUser } from '@/lib/api-auth'
import { RankWeight } from '@/constants/rankWeight'

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req)
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 })
    }
    const company_code = authResult.userData.company_code
    const userRankWeight = authResult.userData.role === 'master' ? 100 : (RankWeight[authResult.userData.rank as keyof typeof RankWeight] ?? 0)
    const userName = authResult.userData.user_name || authResult.userData.name || 'approver'

    const body = await req.json()
    const { deptId, yearMonth, requestedAmount } = body

    if (!deptId || !requestedAmount) {
      return NextResponse.json({ error: '필수 요청 파라미터 누락' }, { status: 400 })
    }

    const adminDb = getAdminDb()
    const budgetRef = adminDb.doc(`Companies/${company_code}/Budgets/${deptId}_${yearMonth}`)
    const budgetSnap = await budgetRef.get()

    if (!budgetSnap.exists) {
      return NextResponse.json({ allowed: false, blockType: 'HARD_BLOCK', message: '부서 예산 미설정' })
    }

    const bData = budgetSnap.data()!
    const totalLimit = (bData.allocated_budget || 0) + (bData.carried_over_amount || 0) + (bData.transferred_amount || 0)
    const currentUsage = (bData.commitment_amount || 0) + (bData.actual_amount || 0)
    const available = totalLimit - currentUsage

    if (requestedAmount <= available) {
      return NextResponse.json({ allowed: true, blockType: 'NONE', availableAmount: available })
    }

    const excess = requestedAmount - available
    const excessPercent = (excess / totalLimit) * 100

    // 1. Hard Block (20% 초과): 원천 차단
    if (excessPercent > 20) {
      return NextResponse.json({
        allowed: false,
        blockType: 'HARD_BLOCK',
        availableAmount: available,
        message: `[Hard Block] 예산 ${excessPercent.toFixed(1)}% 초과로 원천 차단됩니다.`,
      }, { status: 403 })
    }

    // 2. Soft Block (20% 이내 초과): ABAC 전결권자(RankWeight >= 80) 검증 및 Audit Log 적재
    const canApproveSoftBlock = (userRankWeight || 0) >= 80

    if (!canApproveSoftBlock) {
      return NextResponse.json({
        allowed: false,
        blockType: 'SOFT_BLOCK',
        availableAmount: available,
        message: `[Soft Block] 예산 초과 승인을 위해 전결권자(임원/부장급 이상) 권한이 필요합니다.`,
      }, { status: 403 })
    }

    // ABAC 검증 통과 ➔ BudgetAuditLogs 감사 로그 원자적 기록
    await adminDb.collection('Companies').doc(company_code).collection('BudgetAuditLogs').add({
      dept_id: deptId,
      year_month: yearMonth,
      requested_amount: requestedAmount,
      excess_amount: excess,
      excess_percent: excessPercent,
      approved_by: userName || 'approver',
      timestamp: new Date().toISOString(),
      action: 'SOFT_BLOCK_EXCESS_APPROVED',
    })

    return NextResponse.json({
      allowed: true,
      blockType: 'SOFT_BLOCK',
      availableAmount: available,
      message: `[Soft Block 승인] 전결권자 권한으로 예산 ${excessPercent.toFixed(1)}% 초과 기안이 승인되었습니다.`,
    })
  } catch (err: any) {
    console.error('[Budget Check Route Exception]', err)
    return NextResponse.json({ error: err.message || '서버 오류' }, { status: 500 })
  }
}
