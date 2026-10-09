export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { assertTransition } from '@/lib/state-machines/assertTransition';
import { qmsDenied } from '@/lib/qms/qmsPermission';
import { docBranchUid } from '@/lib/branch/docBranch';

// GET /api/qms/capas - CAPA 목록 조회
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const { company_code, role } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'qms', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'view'); if (d) return d; }

    const adminDb = getAdminDb();
    const snapshot = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('qms_capas')
      .orderBy('created_at', 'desc')
      .limit(100)
      .get();

    const capas = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return NextResponse.json({ success: true, capas });
  } catch (error: any) {
    return apiError(error);
  }
}

// POST /api/qms/capas - CAPA 신규 등록
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const { company_code, role, uid, user_name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'qms', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'write'); if (d) return d; }

    const body = await req.json();
    const {
      title,
      ncr_id,
      source = 'NCR_ESCALATION',
      item_code,
      item_name,
      d1_team,
      d2_problem,
      d3_containment,
      d4_root_cause_5why,
      d5_corrective_action,
      d6_implementation_plan,
      d7_prevent_recurrence,
    } = body;

    if (!title || typeof title !== 'string' || !title.trim()) {
      return NextResponse.json({ error: 'title(CAPA 제목)은 필수 필드입니다.' }, { status: 400 });
    }

    const capaDocNo = await generateDocNumber({
      company_code: company_code,
      prefix: 'CAPA',
    });

    const adminDb = getAdminDb();
    const docRef = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('qms_capas')
      .doc();

    const capaData = {
      capa_number: capaDocNo,
      title: title.trim(),
      ncr_id: ncr_id || null,
      source,
      item_code: item_code || '',
      item_name: item_name || '',
      stage: 'ISSUED',
      effectiveness_verified: false,
      d1_team: d1_team || [],
      d2_problem: d2_problem || '',
      d3_containment: d3_containment || '',
      d4_root_cause_5why: d4_root_cause_5why || [],
      d5_corrective_action: d5_corrective_action || '',
      d6_implementation_plan: d6_implementation_plan || '',
      d7_prevent_recurrence: d7_prevent_recurrence || '',
      created_by: uid,
      created_by_name: user_name || '담당자',
      created_at: new Date().toISOString(),
      branch_uid: docBranchUid({ actor: authResult.userData }),
    };

    await docRef.set(capaData);

    return NextResponse.json(
      { success: true, capaId: docRef.id, capa: { id: docRef.id, ...capaData } },
      { status: 201 }
    );
  } catch (error: any) {
    return apiError(error);
  }
}

// PATCH /api/qms/capas - CAPA 단계 전이 및 8D 업데이트 (트랜잭션)
export async function PATCH(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const { company_code, role, uid, user_name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const entitlement = await checkModuleEntitlement(company_code, 'qms', role);
    if (!entitlement.allowed) {
      return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    }
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'write'); if (d) return d; }

    const body = await req.json();
    const { capaId, nextStage, eightDUpdates, effectiveness_verified } = body;

    if (!capaId) {
      return NextResponse.json({ error: 'capaId는 필수 필드입니다.' }, { status: 400 });
    }

    const ARRAY_8D_KEYS = new Set(['d1_team', 'd4_root_cause_5why']);
    const STRING_8D_KEYS = new Set([
      'd2_problem',
      'd3_containment',
      'd5_corrective_action',
      'd6_implementation_plan',
      'd7_prevent_recurrence',
    ]);
    const ALLOWED_8D_KEYS = new Set([...ARRAY_8D_KEYS, ...STRING_8D_KEYS]);

    const sanitized8D: Record<string, string | string[]> = {};
    if (eightDUpdates && typeof eightDUpdates === 'object' && !Array.isArray(eightDUpdates)) {
      for (const [key, val] of Object.entries(eightDUpdates)) {
        if (!ALLOWED_8D_KEYS.has(key)) {
          continue;
        }
        if (ARRAY_8D_KEYS.has(key)) {
          if (!Array.isArray(val) || !val.every((item) => typeof item === 'string')) {
            return NextResponse.json({ error: 'INVALID_8D_FIELD' }, { status: 400 });
          }
          sanitized8D[key] = val;
        } else if (STRING_8D_KEYS.has(key)) {
          if (typeof val !== 'string' || val.length > 2000) {
            return NextResponse.json({ error: 'INVALID_8D_FIELD' }, { status: 400 });
          }
          sanitized8D[key] = val;
        }
      }
    }

    const adminDb = getAdminDb();
    const docRef = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('qms_capas')
      .doc(capaId);

    const updatedData = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) {
        throw new Error('Target CAPA document not found');
      }

      const currentData = snap.data()!;
      const currentStage = currentData.stage || 'ISSUED';

      if (nextStage) {
        assertTransition('QMS_CAPA', currentStage, nextStage);
      }

      const patchFields: Record<string, any> = {
        updated_by: uid,
        updated_by_name: user_name || '담당자',
        updated_at: new Date().toISOString(),
      };

      if (nextStage) {
        patchFields.stage = nextStage;
      }

      if (typeof effectiveness_verified === 'boolean') {
        patchFields.effectiveness_verified = effectiveness_verified;
      }

      Object.keys(sanitized8D).forEach((k) => {
        patchFields[k] = sanitized8D[k];
      });

      tx.update(docRef, patchFields);

      return {
        ...currentData,
        ...patchFields,
      };
    });

    return NextResponse.json({ success: true, capa: { id: capaId, ...updatedData } });
  } catch (error: any) {
    return apiError(error);
  }
}
