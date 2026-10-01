import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { apiError } from '@/lib/apiErrorResponse';
import { evaluateEquipmentPmStatus, calculateNextPmSchedule } from '@/lib/production/preventiveMaintenanceEngine';
import { verifyTokenWithMfa } from '@/lib/api-auth';
import { checkCompanyModules } from '@/lib/subscription/apiModuleGate';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyTokenWithMfa(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const { uid, decoded, userData } = authResult;
    const company_code = userData?.company_code;
    if (!company_code) return NextResponse.json({ error: 'No company' }, { status: 400 });

    const isSubscribed = await checkCompanyModules(company_code, ['production'], userData?.role);
    if (!isSubscribed) return NextResponse.json({ error: 'MODULE_NOT_SUBSCRIBED' }, { status: 403 });

    const snap = await adminDb.collection('Companies').doc(company_code).collection('Equipments').get();
    const nowStr = new Date().toISOString().slice(0, 10);

    const equipments = snap.docs.map((doc: FirebaseFirestore.QueryDocumentSnapshot) => {
      const d = doc.data();
      const meta = {
        equipment_id: doc.id,
        equipment_name: d.name || '설비',
        pm_interval_type: d.pm_interval_type || 'DAYS',
        pm_interval_value: Number(d.pm_interval_value || 90),
        last_maintenance_date: d.last_maintenance_date || d.created_at?.slice?.(0, 10) || nowStr,
        next_pm_date: d.next_pm_date || nowStr,
        current_shots: Number(d.shots_counter || d.shots || 0),
        next_pm_shots: d.next_pm_shots ? Number(d.next_pm_shots) : undefined,
      };
      const evaluation = evaluateEquipmentPmStatus(meta, nowStr);
      return { ...meta, evaluation };
    });

    return NextResponse.json({ success: true, equipments });
  } catch (err: any) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyTokenWithMfa(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const { uid, decoded, userData } = authResult;
    const company_code = userData?.company_code;
    if (!company_code) return NextResponse.json({ error: 'No company' }, { status: 400 });

    const isSubscribed = await checkCompanyModules(company_code, ['production'], userData?.role);
    if (!isSubscribed) return NextResponse.json({ error: 'MODULE_NOT_SUBSCRIBED' }, { status: 403 });

    const body = await req.json();
    const { equipment_id, performed_date, technician_name, cost, downtime_minutes, description, interval_value = 90, interval_type = 'DAYS' } = body;

    const companyRef = adminDb.collection('Companies').doc(company_code);
    const equipRef = companyRef.collection('Equipments').doc(equipment_id);
    const equipDoc = await equipRef.get();
    if (!equipDoc.exists) return NextResponse.json({ error: 'Equipment not found' }, { status: 404 });

    const currentShots = Number(equipDoc.data()?.shots_counter || 0);
    const nextSchedule = calculateNextPmSchedule(performed_date, interval_type, Number(interval_value), currentShots);

    // 1. 기존 Equipments 문서에 PM 일정 직접 업데이트
    await equipRef.update({
      last_maintenance_at: performed_date,
      last_maintenance_date: performed_date,
      next_pm_date: nextSchedule.next_pm_date,
      next_pm_shots: nextSchedule.next_pm_shots || null,
      pm_interval_days: interval_type === 'DAYS' ? Number(interval_value) : null,
      pm_interval_shots: interval_type === 'SHOTS' ? Number(interval_value) : null,
      updated_at: new Date().toISOString(),
    });

    // 2. 수리 상세 이력 MaintenanceLogs 기록
    const logRef = companyRef.collection('MaintenanceLogs').doc();
    await logRef.set({
      equipment_id,
      equipment_name: equipDoc.data()?.name || '설비',
      performed_date,
      technician_name: technician_name || decoded?.email || userData?.email || '',
      cost: Number(cost || 0),
      downtime_minutes: Number(downtime_minutes || 0),
      description: description || '정기 예방보전 점검 완료',
      type: 'PREVENTIVE',
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({ success: true, nextSchedule });
  } catch (err: any) {
    return apiError(err);
  }
}
