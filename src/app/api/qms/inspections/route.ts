export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { getAqlSampleSize, InspectionLevel, AqlValue } from '@/lib/qms/aqlSamplingTable';
import { qmsDenied } from '@/lib/qms/qmsPermission';

// GET /api/qms/inspections?inspectionId=xxx 또는 목록 조회
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'view'); if (d) return d; }

    const { searchParams } = new URL(req.url);
    const inspectionId = searchParams.get('inspectionId');
    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);

    // 단건 상세 조회 (정정 이력 포함)
    if (inspectionId) {
      const docRef = companyRef.collection('qms_inspection_results').doc(inspectionId);
      const docSnap = await docRef.get();
      if (!docSnap.exists) {
        return NextResponse.json({ error: 'Inspection result not found' }, { status: 404 });
      }

      const data = docSnap.data();

      // WORM 패턴: corrections 하위 컬렉션 이력 조회
      const correctionsSnap = await docRef
        .collection('corrections')
        .orderBy('created_at', 'desc')
        .get();

      const corrections = correctionsSnap.docs.map((cDoc) => ({
        id: cDoc.id,
        ...cDoc.data(),
      }));

      return NextResponse.json({
        success: true,
        inspection: {
          id: docSnap.id,
          ...data,
          has_corrections: corrections.length > 0,
          corrections,
        },
      });
    }

    // 목록 조회
    const snapshot = await companyRef
      .collection('qms_inspection_results')
      .orderBy('created_at', 'desc')
      .limit(100)
      .get();

    const items = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return NextResponse.json({ success: true, items });
  } catch (error: any) {
    console.error('[QMS Inspections GET Error]', error);
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
  }
}

// POST /api/qms/inspections - 신규 검사 등록 (ISO 2859-1 AQL 판정)
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid, user_name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'write'); if (d) return d; }

    const body = await req.json();
    const {
      inspection_type,
      item,
      lot,
      lot_size,
      sample_size,
      defect_count = 0,
      inspection_level = 'II',
      aql_value = 2.5,
      inspector_name,
      notes,
    } = body;

    // lot_size 필수 입력 검증
    if (lot_size === undefined || lot_size === null || Number(lot_size) <= 0) {
      return NextResponse.json(
        { error: '로트 수량(lot_size)은 필수 숫자 필드입니다.' },
        { status: 400 }
      );
    }

    const numLotSize = Number(lot_size);
    const numDefectCount = Number(defect_count || 0);

    // ISO 2859-1 AQL 판정 기준 수치 산출
    const aqlRes = getAqlSampleSize(
      numLotSize,
      inspection_level as InspectionLevel,
      aql_value as AqlValue
    );

    // defect_count <= acceptNumber -> PASS, defect_count >= rejectNumber -> FAIL
    let judgment: 'PASS' | 'FAIL' = 'PASS';
    if (numDefectCount > aqlRes.acceptNumber) {
      judgment = 'FAIL';
    }

    let warningMessage: string | null = null;
    if (sample_size && Number(sample_size) !== aqlRes.sampleSize) {
      warningMessage = `입력하신 실제 검사수량(${sample_size})이 ISO 2859-1 권장 시료크기(${aqlRes.sampleSize})와 다릅니다.`;
    }

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const docRef = companyRef.collection('qms_inspection_results').doc();

    const inspectionRecord = {
      inspection_number: `INSP-${new Date().toISOString().slice(0, 7).replace('-', '')}-${docRef.id.slice(0, 5).toUpperCase()}`,
      inspection_type: inspection_type || 'INCOMING',
      item: item || {},
      lot: lot || {},
      lot_size: numLotSize,
      sample_size: sample_size ? Number(sample_size) : aqlRes.sampleSize,
      recommended_sample_size: aqlRes.sampleSize,
      defect_count: numDefectCount,
      judgment,
      status: judgment === 'FAIL' ? 'NCR_TRIGGERED' : 'COMPLETED',
      aql_code_letter: aqlRes.codeLetter,
      aql_accept_number: aqlRes.acceptNumber,
      aql_reject_number: aqlRes.rejectNumber,
      aql_inspection_level: inspection_level,
      aql_target_value: aql_value,
      inspector_name: inspector_name || user_name || '검사원',
      inspector_id: uid,
      notes: notes || '',
      created_at: new Date().toISOString(),
    };

    await docRef.set(inspectionRecord);

    return NextResponse.json(
      {
        success: true,
        inspectionId: docRef.id,
        judgment,
        aql_info: aqlRes,
        warning: warningMessage,
        record: { id: docRef.id, ...inspectionRecord },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('[QMS Inspection POST Error]', error);
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
  }
}

// PATCH /api/qms/inspections - 검사결과 마감 후 WORM 정정 처리
export async function PATCH(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid, user_name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'write'); if (d) return d; }

    const body = await req.json();
    const { inspectionId, correctionReason, correctedFields } = body;

    if (!inspectionId || !correctionReason?.trim() || !correctedFields || typeof correctedFields !== 'object') {
      return NextResponse.json(
        { error: 'inspectionId, correctionReason, correctedFields는 필수 항목입니다.' },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const docRef = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('qms_inspection_results')
      .doc(inspectionId);

    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      return NextResponse.json({ error: 'Target inspection result not found' }, { status: 404 });
    }

    const originalData = docSnap.data() || {};

    // WORM 패턴: 원본 스냅샷 기록
    const originalSnapshot: Record<string, any> = {};
    Object.keys(correctedFields).forEach((key) => {
      originalSnapshot[key] = originalData[key] ?? null;
    });

    const correctionRef = docRef.collection('corrections').doc();

    const correctionRecord = {
      corrected_by: uid,
      corrected_by_name: user_name || '관리자',
      correction_reason: correctionReason.trim(),
      corrected_fields: correctedFields,
      original_snapshot: originalSnapshot,
      created_at: new Date().toISOString(),
    };

    await correctionRef.set(correctionRecord);

    return NextResponse.json({
      success: true,
      message: 'WORM 정정 이력이 원본 수정 없이 하위 컬렉션에 추가 기록되었습니다.',
      correctionId: correctionRef.id,
      record: correctionRecord,
    });
  } catch (error: any) {
    console.error('[QMS Inspection PATCH Correction Error]', error);
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
  }
}
