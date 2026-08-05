import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { companyCode, action, payload } = body

    if (!companyCode || !action) {
      return NextResponse.json({ error: '필수 파라미터 누락' }, { status: 400 })
    }

    const adminDb = getAdminDb()
    const companyRef = adminDb.collection('Companies').doc(companyCode)

    if (action === 'SAVE_MBO_EVALUATION') {
      const { empId, scoreData } = payload
      const mboRef = companyRef.collection('MboEvaluations').doc(empId)
      await mboRef.set({
        ...scoreData,
        updated_at: new Date().toISOString(),
      }, { merge: true })
      return NextResponse.json({ success: true, message: `사원 #${empId} MBO 다면 고과 평가가 확정 적재되었습니다.` })
    }

    if (action === 'LOG_WBS_MAN_HOUR') {
      const { taskId, loggedHours, hourlyRate } = payload
      const wbsRef = companyRef.collection('WbsTasks').doc(taskId)
      await wbsRef.set({
        logged_hours: loggedHours,
        total_labor_cost: loggedHours * hourlyRate,
        updated_at: new Date().toISOString(),
      }, { merge: true })
      return NextResponse.json({ success: true, message: `WBS 태스크 #${taskId} 실공수 ${loggedHours}시간이 적재되었습니다.` })
    }

    return NextResponse.json({ error: 'Invalid HR Action' }, { status: 400 })
  } catch (err: any) {
    console.error('[HR MBO Route Exception]', err)
    return NextResponse.json({ error: err.message || '서버 오류' }, { status: 500 })
  }
}
