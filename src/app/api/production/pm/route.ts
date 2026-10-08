import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { apiError } from '@/lib/apiErrorResponse';
import { evaluateEquipmentPmStatus, calculateNextPmSchedule } from '@/lib/production/preventiveMaintenanceEngine';
import { verifyTokenWithMfa } from '@/lib/api-auth';
import { checkCompanyModules } from '@/lib/subscription/apiModuleGate';
import { toKstDateString } from '@/lib/kst';
import { checkWritePermission } from '@/utils/permissions';
import { readBranchSwitch, scopeAdminQuery } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';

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

    const switchOn = await readBranchSwitch(adminDb, company_code);
    const scope = branchScope(userData, switchOn);
    const equipCol = adminDb.collection('Companies').doc(company_code).collection('Equipments');
    const equipQuery = scope === 'ALL' ? equipCol : scopeAdminQuery(equipCol, scope);
    const snap = await equipQuery.get();
    const nowStr = toKstDateString();

    const equipments = snap.docs.map((doc: FirebaseFirestore.QueryDocumentSnapshot) => {
      const d = doc.data();
      const hasPm = Boolean(d.last_maintenance_date || d.next_pm_date);
      const meta = {
        equipment_id: doc.id,
        equipment_name: d.name || '설비',
        pm_interval_type: d.pm_interval_type || 'DAYS',
        pm_interval_value: Number(d.pm_interval_value || 90),
        last_maintenance_date: d.last_maintenance_date || null,
        next_pm_date: d.next_pm_date || (d.last_maintenance_date ? calculateNextPmSchedule(d.last_maintenance_date, d.pm_interval_type || 'DAYS', Number(d.pm_interval_value || 90)).next_pm_date : null),
        current_shots: Number(d.shots_counter || d.shots || 0),
        next_pm_shots: d.next_pm_shots ? Number(d.next_pm_shots) : undefined,
      };

      if (!hasPm) {
        return {
          ...meta,
          last_maintenance_date: null,
          next_pm_date: null,
          scheduled: false,
          evaluation: null,
        };
      }

      const evaluation = evaluateEquipmentPmStatus(meta as any, nowStr);
      return { ...meta, scheduled: true, evaluation };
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

    const role = userData?.role;
    const isMasterOrAdmin = role === 'master' || role === 'admin';
    const hasWritePermission = isMasterOrAdmin || await checkWritePermission(uid, company_code, 'canWriteProduction', adminDb);
    if (!hasWritePermission) {
      return NextResponse.json({ error: '생산 쓰기 권한(canWriteProduction)이 없습니다.' }, { status: 403 });
    }

    const body = await req.json();
    const {
      equipment_id,
      performed_date,
      technician_name,
      cost,
      downtime_minutes,
      description,
      interval_value = 90,
      interval_type = 'DAYS',
    } = body;

    if (typeof equipment_id !== 'string' || !equipment_id.trim()) {
      return NextResponse.json({ error: '설비 ID가 필요합니다.' }, { status: 400 });
    }

    if (typeof performed_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(performed_date)) {
      return NextResponse.json({ error: '점검일 형식(YYYY-MM-DD)이 올바르지 않습니다.' }, { status: 400 });
    }
    const [pYear, pMonth, pDay] = performed_date.split('-').map(Number);
    const parsedDate = new Date(Date.UTC(pYear, pMonth - 1, pDay));
    if (
      parsedDate.getUTCFullYear() !== pYear ||
      parsedDate.getUTCMonth() !== pMonth - 1 ||
      parsedDate.getUTCDate() !== pDay
    ) {
      return NextResponse.json({ error: '실재하지 않는 점검일입니다.' }, { status: 400 });
    }
    const todayKst = toKstDateString();
    if (performed_date > todayKst) {
      return NextResponse.json({ error: '점검일은 오늘 이후일 수 없습니다.' }, { status: 400 });
    }

    if (interval_type !== 'DAYS' && interval_type !== 'SHOTS') {
      return NextResponse.json({ error: '주기 유형은 DAYS 또는 SHOTS여야 합니다.' }, { status: 400 });
    }

    const intVal = Number(interval_value);
    if (!Number.isInteger(intVal) || intVal <= 0) {
      return NextResponse.json({ error: '점검 주기는 1 이상의 양의 정수여야 합니다.' }, { status: 400 });
    }
    if (interval_type === 'DAYS' && intVal > 3650) {
      return NextResponse.json({ error: '일자 기준 주기는 3650일 이하여야 합니다.' }, { status: 400 });
    }
    if (interval_type === 'SHOTS' && intVal > 10000000) {
      return NextResponse.json({ error: '타수 기준 주기는 10,000,000타 이하여야 합니다.' }, { status: 400 });
    }

    if (cost !== undefined && cost !== null && cost !== '') {
      const numCost = Number(cost);
      if (isNaN(numCost) || !Number.isFinite(numCost) || numCost < 0) {
        return NextResponse.json({ error: '비용은 0 이상의 유한수여야 합니다.' }, { status: 400 });
      }
    }
    if (downtime_minutes !== undefined && downtime_minutes !== null && downtime_minutes !== '') {
      const numDowntime = Number(downtime_minutes);
      if (isNaN(numDowntime) || !Number.isFinite(numDowntime) || numDowntime < 0) {
        return NextResponse.json({ error: '정지 시간은 0 이상의 유한수여야 합니다.' }, { status: 400 });
      }
    }

    if (description !== undefined && description !== null && typeof description === 'string' && description.length > 500) {
      return NextResponse.json({ error: '점검 내용은 500자 이하여야 합니다.' }, { status: 400 });
    }

    const companyRef = adminDb.collection('Companies').doc(company_code);
    const equipRef = companyRef.collection('Equipments').doc(equipment_id);
    const equipDoc = await equipRef.get();
    if (!equipDoc.exists) return NextResponse.json({ error: 'Equipment not found' }, { status: 404 });

    const currentShots = Number(equipDoc.data()?.shots_counter || 0);
    const nextSchedule = calculateNextPmSchedule(performed_date, interval_type, intVal, currentShots);

    // 1. 기존 Equipments 문서에 PM 일정 직접 업데이트
    await equipRef.update({
      last_maintenance_at: performed_date,
      last_maintenance_date: performed_date,
      next_pm_date: nextSchedule.next_pm_date,
      next_pm_shots: nextSchedule.next_pm_shots || null,
      pm_interval_days: interval_type === 'DAYS' ? intVal : null,
      pm_interval_shots: interval_type === 'SHOTS' ? intVal : null,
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
