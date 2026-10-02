export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { qmsDenied } from '@/lib/qms/qmsPermission';

// POST /api/qms/coa - 시험성적서(CoA) 발행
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
    const { inspection_id, customer_name = '고객사', test_items, remarks } = body;

    if (!inspection_id) {
      return NextResponse.json({ error: 'inspection_id는 필수 항목입니다.' }, { status: 400 });
    }

    // test_items 배열 검증 (배열 형태 필수)
    if (!Array.isArray(test_items)) {
      return NextResponse.json(
        { error: '시험 항목(test_items)이 없어 CoA를 발행할 수 없습니다. 실측 데이터를 입력하세요.' },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const inspRef = companyRef.collection('qms_inspection_results').doc(inspection_id);
    const inspSnap = await inspRef.get();

    if (!inspSnap.exists) {
      return NextResponse.json({ error: '검사 결과를 찾을 수 없습니다.' }, { status: 404 });
    }

    const inspData = inspSnap.data()!;
    let finalJudgment = inspData.judgment;

    // WORM 정정 하위컬렉션(corrections) 이력 확인: 가장 최근 정정 판정으로 최종 판정 판단
    const correctionsRef = inspRef.collection('corrections');
    const correctionsSnap = await correctionsRef.orderBy('created_at', 'desc').get();

    if (correctionsSnap && !correctionsSnap.empty) {
      const docs = [...correctionsSnap.docs].sort((a: any, b: any) => {
        const dateA = a.data()?.created_at || '';
        const dateB = b.data()?.created_at || '';
        return dateB.localeCompare(dateA);
      });

      for (const cDoc of docs) {
        const cData = cDoc.data() || {};
        const correctedJudgment = cData.corrected_fields?.judgment ?? cData.judgment;
        if (correctedJudgment !== undefined && correctedJudgment !== null) {
          finalJudgment = correctedJudgment;
          break;
        }
      }
    }

    if (finalJudgment !== 'PASS') {
      return NextResponse.json(
        { error: `합격(PASS) 판정된 검사만 CoA를 발행할 수 있습니다. (현재 판정: ${finalJudgment || '미정'})` },
        { status: 400 }
      );
    }

    const coaNumber = await generateDocNumber({
      company_code: company_code,
      prefix: 'COA',
    });

    const coaDocRef = companyRef.collection('qms_coas').doc();
    const coaRecord = {
      coa_number: coaNumber,
      inspection_id,
      inspection_number: inspData.inspection_number || '',
      item_code: inspData.item?.item_code || inspData.item_code || '',
      item_name: inspData.item?.item_name || inspData.item_name || '',
      lot_number: inspData.lot?.lot_number || inspData.lot_number || '',
      customer_name,
      test_items,
      final_judgment: 'PASS',
      remarks: remarks || '',
      issued_by: uid,
      issued_by_name: user_name || '검사원',
      issued_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    };

    await coaDocRef.set(coaRecord);

    return NextResponse.json(
      { success: true, coaId: coaDocRef.id, coa: { id: coaDocRef.id, ...coaRecord } },
      { status: 201 }
    );
  } catch (error: any) {
    return apiError(error);
  }
}

// GET /api/qms/coa - 시험성적서(CoA) 단건/검사별/목록 조회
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

    const url = new URL(req.url);
    const id = url.searchParams.get('id');
    const inspectionId = url.searchParams.get('inspection_id');

    const adminDb = getAdminDb();
    const coasRef = adminDb.collection('Companies').doc(company_code).collection('qms_coas');

    if (id) {
      const snap = await coasRef.doc(id).get();
      if (!snap.exists) {
        return NextResponse.json({ error: '성적서를 찾을 수 없습니다.' }, { status: 404 });
      }
      return NextResponse.json({ success: true, coa: { id: snap.id, ...snap.data() } });
    }

    if (inspectionId) {
      const snap = await coasRef.where('inspection_id', '==', inspectionId).limit(1).get();
      if (snap.empty) {
        return NextResponse.json({ error: '해당 검사의 성적서를 찾을 수 없습니다.' }, { status: 404 });
      }
      const doc = snap.docs[0];
      return NextResponse.json({ success: true, coa: { id: doc.id, ...doc.data() } });
    }

    const snap = await coasRef.orderBy('issued_at', 'desc').limit(50).get();
    const coas = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    return NextResponse.json({ success: true, coas });
  } catch (error: any) {
    return apiError(error);
  }
}

