export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { getAqlSampleSize, InspectionLevel, AqlValue } from '@/lib/qms/aqlSamplingTable';
import { qmsDenied } from '@/lib/qms/qmsPermission';
import { docBranchUid } from '@/lib/branch/docBranch';
import {
  generateInspectionNumber,
  validateIdempotencyKey,
  hashString,
  hashRequestBody,
  validateLegacyInspectionInput,
  FORBIDDEN_CORRECTION_FIELDS,
  ALLOWED_CORRECTION_FIELDS,
} from '@/lib/qms/inspectionService';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const { company_code } = authResult.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    const d = await qmsDenied(authResult.uid, authResult.userData, 'view');
    if (d) return d;

    const { searchParams } = new URL(req.url);
    const inspectionId = searchParams.get('inspectionId');
    const statusParam = searchParams.get('status');
    const lotId = searchParams.get('lot_id');
    const limit = Math.min(200, Math.max(1, Number(searchParams.get('limit') || 100)));
    const cursor = searchParams.get('cursor');

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const coll = companyRef.collection('qms_inspection_results');

    if (inspectionId) {
      const docSnap = await coll.doc(inspectionId).get();
      if (!docSnap.exists) return NextResponse.json({ error: 'Inspection result not found' }, { status: 404 });
      const correctionsSnap = await docSnap.ref.collection('corrections').orderBy('created_at', 'desc').get();
      const corrections = correctionsSnap.docs.map((c) => ({ id: c.id, ...c.data() }));
      return NextResponse.json({
        success: true,
        inspection: { id: docSnap.id, ...docSnap.data(), has_corrections: corrections.length > 0, corrections },
      });
    }

    let query: FirebaseFirestore.Query = coll;
    const hasFilter = Boolean(statusParam || lotId);
    if (statusParam) query = query.where('status', '==', statusParam);
    else if (lotId) query = query.where('lot_id', '==', lotId);
    else query = query.orderBy('created_at', 'desc');

    if (cursor) {
      const cursorSnap = await coll.doc(cursor).get();
      if (cursorSnap.exists) query = query.startAfter(cursorSnap);
    }
    query = query.limit(limit);

    const snapshot = await query.get();
    let items = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    if (statusParam && lotId) items = items.filter((it: any) => it.lot_id === lotId);
    if (hasFilter) items.sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    const nextCursor = items.length === limit ? items[items.length - 1].id : null;

    let pendingCount: number | undefined;
    if (statusParam === 'PENDING_INSPECTION') {
      const countSnap = await coll.where('status', '==', 'PENDING_INSPECTION').count().get();
      pendingCount = countSnap.data().count;
    }

    return NextResponse.json({ success: true, items, next_cursor: nextCursor, pending_count: pendingCount });
  } catch (error: unknown) {
    return apiError(error, '검사 결과 조회 중 서버 오류가 발생했습니다.', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const { company_code, uid, user_name } = authResult.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    const d = await qmsDenied(authResult.uid, authResult.userData, 'write');
    if (d) return d;

    const body = await req.json();
    const idemKey = req.headers.get('Idempotency-Key') || body.idempotency_key;
    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const coll = companyRef.collection('qms_inspection_results');

    if (idemKey) {
      if (!validateIdempotencyKey(idemKey)) {
        return NextResponse.json({ error: 'Idempotency-Key 형식이 올바르지 않습니다.' }, { status: 400 });
      }
      const hashedKey = hashString(idemKey);
      const reqBodyHash = hashRequestBody(body);
      const existingDocRef = coll.doc(`INSP_${hashedKey}`);
      const existingDocSnap = await existingDocRef.get();
      if (existingDocSnap.exists) {
        const storedHash = existingDocSnap.data()?.request_hash;
        if (storedHash && storedHash !== reqBodyHash) {
          return NextResponse.json({ error: '동일한 멱등 키에 다른 본문이 전송되었습니다.', code: 'IDEMPOTENCY_CONFLICT' }, { status: 409 });
        }
        return NextResponse.json({ success: true, idempotent: true, inspectionId: existingDocRef.id, ...existingDocSnap.data() });
      }
    }

    const docRef = idemKey ? coll.doc(`INSP_${hashString(idemKey)}`) : coll.doc();
    const inspectionNumber = generateInspectionNumber(docRef.id);
    const nowIso = new Date().toISOString();

    if (body.pending === true) {
      const lotSizeNum = Number(body.lot_size);
      if (!Number.isInteger(lotSizeNum) || lotSizeNum < 1) {
        return NextResponse.json({ error: '로트 수량(lot_size)은 1 이상의 정수여야 합니다.', code: 'INVALID_INPUT' }, { status: 400 });
      }
      const record = {
        inspection_number: inspectionNumber,
        inspection_type: body.inspection_type || 'INCOMING',
        item: body.item || {},
        lot: body.lot || {},
        lot_id: body.lot_id || null,
        lot_size: lotSizeNum,
        warehouse_id: body.warehouse_id || null,
        previous_inspection_id: body.previous_inspection_id || null,
        status: 'PENDING_INSPECTION',
        judgment: null,
        inspector_id: uid,
        inspector_name: user_name || '검사원',
        request_hash: idemKey ? hashRequestBody(body) : null,
        created_at: nowIso,
        branch_uid: docBranchUid({ actor: authResult.userData }),
      };
      try {
        await docRef.create(record);
      } catch (err: any) {
        if (err?.code === 6 || err?.code === 'ALREADY_EXISTS' || err?.message?.includes('already exists')) {
          const exSnap = await docRef.get(), exData = exSnap.data() || {};
          if (exData.request_hash && exData.request_hash !== (idemKey ? hashRequestBody(body) : null)) {
            return NextResponse.json({ error: '동일한 멱등 키에 다른 본문이 전송되었습니다.', code: 'IDEMPOTENCY_CONFLICT' }, { status: 409 });
          }
          return NextResponse.json({ success: true, idempotent: true, inspectionId: docRef.id, ...exData });
        }
        throw err;
      }
      return NextResponse.json({ success: true, inspectionId: docRef.id, record: { id: docRef.id, ...record } }, { status: 201 });
    }

    const candidateKeys = Array.from(new Set([
      body.item?.item_id,
      body.item?.sku_code,
      body.item_code,
      body.item_id,
      body.item?.matCode,
    ].filter((k): k is string => typeof k === 'string' && k.trim().length > 0)));

    if (candidateKeys.length === 0) {
      return NextResponse.json({ error: '품목 식별자(item.item_id, sku_code 등)는 필수입니다.', code: 'ITEM_IDENTIFIER_REQUIRED' }, { status: 400 });
    }

    const inspType = body.inspection_type || 'INCOMING';
    for (const key of candidateKeys) {
      const matchSnap = await companyRef.collection('qms_specs').where('match_keys', 'array-contains', key).get();
      if (matchSnap.docs.some((d) => d.data().active === true && (!d.data().inspection_type || d.data().inspection_type === inspType))) {
        return NextResponse.json({ error: '활성 검사 기준서가 존재하는 품목은 기준서 기반으로 검사를 실행해야 합니다.', code: 'SPEC_REQUIRED' }, { status: 409 });
      }
      const itemKeySnap = await companyRef.collection('qms_specs').where('item_key', '==', key).get();
      if (itemKeySnap.docs.some((d) => d.data().active === true && (!d.data().inspection_type || d.data().inspection_type === inspType))) {
        return NextResponse.json({ error: '활성 검사 기준서가 존재하는 품목은 기준서 기반으로 검사를 실행해야 합니다.', code: 'SPEC_REQUIRED' }, { status: 409 });
      }
    }

    const check = validateLegacyInspectionInput(body);
    if (!check.valid) return NextResponse.json({ error: check.error, code: 'INVALID_INPUT' }, { status: 400 });

    const numLot = Number(body.lot_size);
    const numDefect = Number(body.defect_count ?? 0);
    const aqlRes = getAqlSampleSize(numLot, (body.inspection_level || 'II') as InspectionLevel, (body.aql_value || 2.5) as AqlValue);
    const judgment = numDefect > aqlRes.acceptNumber ? 'FAIL' : 'PASS';

    const legacyRecord = {
      inspection_number: inspectionNumber,
      inspection_type: body.inspection_type || 'INCOMING',
      item: body.item || {},
      lot: body.lot || {},
      lot_size: numLot,
      sample_size: body.sample_size ? Number(body.sample_size) : aqlRes.sampleSize,
      recommended_sample_size: aqlRes.sampleSize,
      defect_count: numDefect,
      judgment,
      status: judgment === 'FAIL' ? 'NCR_TRIGGERED' : 'COMPLETED',
      aql_code_letter: aqlRes.codeLetter,
      aql_accept_number: aqlRes.acceptNumber,
      aql_reject_number: aqlRes.rejectNumber,
      aql_inspection_level: body.inspection_level || 'II',
      aql_target_value: body.aql_value || 2.5,
      inspector_name: user_name || '검사원',
      inspector_id: uid,
      notes: body.notes || '',
      request_hash: idemKey ? hashRequestBody(body) : null,
      created_at: nowIso,
      branch_uid: docBranchUid({ actor: authResult.userData }),
    };
    try {
      await docRef.create(legacyRecord);
    } catch (err: any) {
      if (err?.code === 6 || err?.code === 'ALREADY_EXISTS' || err?.message?.includes('already exists')) {
        const exSnap = await docRef.get(), exData = exSnap.data() || {};
        if (exData.request_hash && exData.request_hash !== (idemKey ? hashRequestBody(body) : null)) {
          return NextResponse.json({ error: '동일한 멱등 키에 다른 본문이 전송되었습니다.', code: 'IDEMPOTENCY_CONFLICT' }, { status: 409 });
        }
        return NextResponse.json({ success: true, idempotent: true, inspectionId: docRef.id, ...exData });
      }
      throw err;
    }
    return NextResponse.json({ success: true, inspectionId: docRef.id, judgment, record: { id: docRef.id, ...legacyRecord } }, { status: 201 });
  } catch (error: unknown) {
    return apiError(error, '검사 등록 처리 중 서버 오류가 발생했습니다.', 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const { company_code, uid, user_name } = authResult.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    const d = await qmsDenied(authResult.uid, authResult.userData, 'write');
    if (d) return d;

    const body = await req.json();
    const inspectionId = body.inspectionId;
    const correctionReason = body.correctionReason || body.reason;
    const correctedFields = body.correctedFields || body.corrections;
    if (!inspectionId || !correctionReason?.trim() || !correctedFields || typeof correctedFields !== 'object') {
      return NextResponse.json({ error: '필수 항목이 누락되었습니다.' }, { status: 400 });
    }

    for (const key of Object.keys(correctedFields)) {
      if (FORBIDDEN_CORRECTION_FIELDS.has(key) || !ALLOWED_CORRECTION_FIELDS.has(key)) {
        return NextResponse.json({ error: `정정할 수 없거나 허용되지 않은 필드입니다: ${key}`, code: 'FORBIDDEN_CORRECTION_FIELD' }, { status: 400 });
      }
    }

    const adminDb = getAdminDb();
    const docRef = adminDb.collection('Companies').doc(company_code).collection('qms_inspection_results').doc(inspectionId);
    const docSnap = await docRef.get();
    if (!docSnap.exists) return NextResponse.json({ error: 'Target inspection result not found' }, { status: 404 });

    const originalData = docSnap.data() || {};
    const originalSnapshot: Record<string, unknown> = {};
    Object.keys(correctedFields).forEach((key) => { originalSnapshot[key] = originalData[key] ?? null; });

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
    return NextResponse.json({ success: true, correctionId: correctionRef.id, record: correctionRecord });
  } catch (error: unknown) {
    return apiError(error, '검사 정정 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
