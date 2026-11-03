export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { qmsDenied } from '@/lib/qms/qmsPermission';
import { sanitizeEightDUpdates } from '@/services/qms/capas/capaEightD';
import { runCapaTransition } from '@/services/qms/capas/capaTransition';
import { buildCapaRecord } from '@/services/qms/capas/capaRecord';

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
    const { title } = body;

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

    const capaData = buildCapaRecord(body, capaDocNo, uid, user_name, authResult.userData);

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

    const sanitized8D = sanitizeEightDUpdates(eightDUpdates);
    if (!sanitized8D) {
      return NextResponse.json({ error: 'INVALID_8D_FIELD' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const docRef = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('qms_capas')
      .doc(capaId);

    const updatedData = await runCapaTransition(adminDb, {
      docRef,
      nextStage,
      effectiveness_verified,
      sanitized8D,
      uid,
      user_name,
    });

    return NextResponse.json({ success: true, capa: { id: capaId, ...updatedData } });
  } catch (error: any) {
    if (error?.message === 'Target CAPA document not found') {
      return NextResponse.json({ error: 'CAPA 문서를 찾을 수 없습니다.', code: 'CAPA_NOT_FOUND' }, { status: 404 });
    }
    return apiError(error);
  }
}
