import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { verifyUser } from '@/lib/api-auth'
import { checkWritePermission } from '@/utils/permissions'

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const userCompanyCode = authResult.userData.company_code;

    const body = await req.json()
    const { company_code, action, payload } = body

    const targetCompanyCode = company_code || userCompanyCode;

    if (!targetCompanyCode || !action) {
      return NextResponse.json({ error: '필수 파라미터 누락' }, { status: 400 })
    }

    if (userCompanyCode !== targetCompanyCode) {
      return NextResponse.json({ error: '🚨 [보안 거부] 타사 생산계획 권한이 없습니다.' }, { status: 403 });
    }

    const adminDb = getAdminDb()
    const canWrite = await checkWritePermission(authResult.uid, targetCompanyCode, 'canWriteProduction', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '생산/MES 쓰기 권한이 없습니다. (권한: canWriteProduction)' }, { status: 403 });
    }

    const companyRef = adminDb.collection('Companies').doc(targetCompanyCode)

    if (action === 'CONFIRM_MPS') {
      interface MpsPlanInput {
        plan_id: string;
        [key: string]: unknown;
      }
      const rawPlans = body.planData?.scheduledPlans ?? body.planData?.plans ?? body.payload?.plans ?? body.plans;
      if (!Array.isArray(rawPlans) || rawPlans.length === 0) {
        return NextResponse.json({ error: '유효한 MPS 계획 목록이 누락되었거나 비어있습니다.' }, { status: 400 });
      }

      for (const p of rawPlans) {
        if (!p || typeof p !== 'object' || !p.plan_id || String(p.plan_id).trim() === '') {
          return NextResponse.json({ error: 'MPS 계획 항목의 plan_id가 유효하지 않습니다.' }, { status: 400 });
        }
      }

      const plans = rawPlans as MpsPlanInput[];
      const mpsBatch = adminDb.batch();
      const nowIso = new Date().toISOString();
      plans.forEach((rawPlan) => {
        const {
          status: _s,
          production_order_id: _poid,
          mrp_run_id: _mrid,
          confirmed_by: _cb,
          confirmed_at: _ca,
          ...cleanPlan
        } = rawPlan;

        const pRef = companyRef.collection('MpsPlans').doc(rawPlan.plan_id);
        mpsBatch.set(
          pRef,
          {
            ...cleanPlan,
            status: 'CONFIRMED',
            confirmed_by: authResult.uid,
            confirmed_at: nowIso,
            created_at: nowIso,
          },
          { merge: true }
        );
      });
      await mpsBatch.commit();
      return NextResponse.json({ success: true, message: `MPS 주생산계획 ${plans.length}건 확정 완료` });
    }

    if (action === 'RECORD_STAMPING') {
      const { moldId, additionalStampingCount } = payload
      const moldRef = companyRef.collection('EquipmentMolds').doc(moldId)
      
      let updatedStatus = 'NORMAL'
      await adminDb.runTransaction(async (transaction) => {
        const mSnap = await transaction.get(moldRef)
        if (!mSnap.exists) {
          throw new Error(`금형 #${moldId} 정보를 찾을 수 없습니다.`)
        }
        const data = mSnap.data()!
        const newCount = (data.accumulated_stamping_count || 0) + Number(additionalStampingCount || 0)
        const maxLimit = data.max_stamping_limit || 500000
        const wearPercent = Math.min(100, Math.round((newCount / maxLimit) * 100))

        if (wearPercent >= 100) updatedStatus = 'REPLACE_REQUIRED'
        else if (wearPercent >= 85) updatedStatus = 'MAINTENANCE_REQUIRED'

        transaction.update(moldRef, {
          accumulated_stamping_count: newCount,
          wear_percent: wearPercent,
          status: updatedStatus,
          updated_at: new Date().toISOString(),
        })
      })

      return NextResponse.json({ success: true, newStatus: updatedStatus })
    }

    return NextResponse.json({ error: 'Invalid MPS Action' }, { status: 400 })
  } catch (err: any) {
    return apiError(err);
  }
}
