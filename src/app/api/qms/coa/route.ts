export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { qmsDenied } from '@/lib/qms/qmsPermission';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const { company_code, uid, user_name } = authResult.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const entitlement = await checkModuleEntitlement(company_code, 'qms');
    if (!entitlement.allowed) return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    const d = await qmsDenied(authResult.uid, authResult.userData, 'write');
    if (d) return d;

    const body = await req.json();
    const { inspection_id, customer_name = '고객사', test_items, remarks } = body;
    if (!inspection_id) return NextResponse.json({ error: 'inspection_id는 필수 항목입니다.' }, { status: 400 });

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const coasColl = companyRef.collection('qms_coas');

    const inspRef = companyRef.collection('qms_inspection_results').doc(inspection_id);
    const inspSnap = await inspRef.get();
    if (!inspSnap.exists) return NextResponse.json({ error: '검사 결과를 찾을 수 없습니다.' }, { status: 404 });

    const inspData = inspSnap.data()!;
    const finalJudgment = inspData.effective_judgment ?? inspData.judgment;

    if (finalJudgment !== 'PASS' && finalJudgment !== 'CONDITIONAL_PASS') {
      return NextResponse.json({
        error: `합격(PASS) 또는 특채(CONDITIONAL_PASS) 판정된 검사만 CoA를 발행할 수 있습니다. (현재 판정: ${finalJudgment || '미정'})`,
      }, { status: 400 });
    }

    let finalTestItems: Array<Record<string, unknown>> = [];
    let testItemsSource = 'CLIENT';

    if (Array.isArray(inspData.item_summary) && inspData.item_summary.length > 0) {
      testItemsSource = 'MEASURED';
      finalTestItems = inspData.item_summary.map((it: Record<string, unknown>) => {
        let specStr = '합/부';
        if (it.lower !== null && it.lower !== undefined && it.upper !== null && it.upper !== undefined) {
          specStr = `${it.lower} ~ ${it.upper}`;
        } else if (it.lower !== null && it.lower !== undefined) {
          specStr = `≥ ${it.lower}`;
        } else if (it.upper !== null && it.upper !== undefined) {
          specStr = `≤ ${it.upper}`;
        }

        let resultStr = it.ng === 0 ? '전수 OK' : `${it.ng}건 NG`;
        if (it.min !== null && it.min !== undefined && it.max !== null && it.max !== undefined) {
          resultStr = `${it.min} ~ ${it.max}`;
        }

        return {
          name: it.name,
          unit: it.unit || '',
          spec: specStr,
          result: resultStr,
          judgment: it.judgment || (Number(it.ng || 0) === 0 ? 'PASS' : 'FAIL'),
        };
      });
    } else {
      if (!Array.isArray(test_items)) {
        return NextResponse.json({ error: '시험 항목(test_items)이 없어 CoA를 발행할 수 없습니다. 실측 데이터를 입력하세요.' }, { status: 400 });
      }
      finalTestItems = test_items;
    }

    const coaDocId = `COA_${inspection_id}_${finalJudgment}`;
    const coaDocRef = coasColl.doc(coaDocId);

    const txResult = await adminDb.runTransaction(async (tx) => {
      const existingCoaSnap = await tx.get(coaDocRef);
      if (existingCoaSnap.exists) {
        const id = existingCoaSnap.id || coaDocRef.id;
        return {
          idempotent: true,
          status: 200,
          coaId: id,
          coa: { id, ...existingCoaSnap.data() },
        };
      }

      const coaNumber = await generateDocNumber({
        company_code,
        prefix: 'COA',
        transaction: tx,
      });
      const nowIso = new Date().toISOString();

      const coaRecord = {
        coa_number: coaNumber,
        inspection_id,
        inspection_number: inspData.inspection_number || '',
        item_code: inspData.item?.item_code || inspData.item?.sku_code || inspData.item_code || '',
        item_name: inspData.item?.item_name || inspData.item_name || '',
        lot_number: inspData.lot?.lot_number || inspData.lot_number || '',
        customer_name,
        test_items: finalTestItems,
        test_items_source: testItemsSource,
        final_judgment: finalJudgment,
        concession_reason: finalJudgment === 'CONDITIONAL_PASS' ? (inspData.concession?.reason || '') : null,
        remarks: remarks || '',
        issued_by: uid,
        issued_by_name: user_name || '검사원',
        issued_at: nowIso,
        created_at: nowIso,
      };

      tx.create(coaDocRef, coaRecord);
      return {
        idempotent: false,
        status: 201,
        coaId: coaDocRef.id,
        coa: { id: coaDocRef.id, ...coaRecord },
      };
    });

    const { status = 201, ...rest } = txResult;
    return NextResponse.json({ success: true, ...rest }, { status });
  } catch (error: unknown) {
    const err = error as { status?: number; code?: string; message?: string };
    const status = err.status && Number.isInteger(err.status) && err.status >= 400 && err.status <= 599 ? err.status : 500;
    return NextResponse.json({ error: err.message || 'Server error', code: err.code }, { status });
  }
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const { company_code } = authResult.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const entitlement = await checkModuleEntitlement(company_code, 'qms');
    if (!entitlement.allowed) return NextResponse.json({ error: entitlement.reason || 'Forbidden' }, { status: 403 });
    const d = await qmsDenied(authResult.uid, authResult.userData, 'view');
    if (d) return d;

    const url = new URL(req.url);
    const id = url.searchParams.get('id');
    const inspectionId = url.searchParams.get('inspection_id');
    const adminDb = getAdminDb();
    const coasRef = adminDb.collection('Companies').doc(company_code).collection('qms_coas');

    if (id) {
      const snap = await coasRef.doc(id).get();
      if (!snap.exists) return NextResponse.json({ error: '성적서를 찾을 수 없습니다.' }, { status: 404 });
      return NextResponse.json({ success: true, coa: { id: snap.id, ...snap.data() } });
    }

    if (inspectionId) {
      const snap = await coasRef.where('inspection_id', '==', inspectionId).limit(1).get();
      if (snap.empty) return NextResponse.json({ error: '해당 검사의 성적서를 찾을 수 없습니다.' }, { status: 404 });
      const doc = snap.docs[0];
      return NextResponse.json({ success: true, coa: { id: doc.id, ...doc.data() } });
    }

    const snap = await coasRef.orderBy('issued_at', 'desc').limit(50).get();
    const coas = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    return NextResponse.json({ success: true, coas });
  } catch (error: unknown) {
    return apiError(error);
  }
}
