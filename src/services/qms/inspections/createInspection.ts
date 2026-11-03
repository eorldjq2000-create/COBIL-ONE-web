// 검사 결과 등록(대기 등록·레거시 즉시 판정) 본문 (route.ts 에서 분리, 응답·상태코드·쓰기 순서 그대로)
import { NextResponse } from 'next/server';
import { getAqlSampleSize, InspectionLevel, AqlValue } from '@/lib/qms/aqlSamplingTable';
import { docBranchUid } from '@/lib/branch/docBranch';
import {
  generateInspectionNumber,
  hashString,
  hashRequestBody,
  validateLegacyInspectionInput,
} from '@/lib/qms/inspectionService';
import { assertNoActiveSpec } from './inspectionSpecGuard';

export interface CreateInspectionInput {
  body: any;
  idemKey: string | null | undefined;
  companyRef: FirebaseFirestore.DocumentReference;
  coll: FirebaseFirestore.CollectionReference;
  uid: string;
  user_name?: string;
  actor: unknown;
}

/** docRef.create — 이미 있으면(동시 멱등 재요청) 저장된 해시와 비교해 409 또는 idempotent 응답 */
async function createOrReplay(
  docRef: FirebaseFirestore.DocumentReference,
  record: Record<string, unknown>,
  body: any,
  idemKey: string | null | undefined,
): Promise<NextResponse | null> {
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
  return null;
}

export async function createInspection(input: CreateInspectionInput): Promise<NextResponse> {
  const { body, idemKey, companyRef, coll, uid, user_name, actor } = input;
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
      branch_uid: docBranchUid({ actor }),
    };
    const replay = await createOrReplay(docRef, record, body, idemKey);
    if (replay) return replay;
    return NextResponse.json({ success: true, inspectionId: docRef.id, record: { id: docRef.id, ...record } }, { status: 201 });
  }

  const specBlocked = await assertNoActiveSpec(companyRef, body);
  if (specBlocked) return specBlocked;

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
    branch_uid: docBranchUid({ actor }),
  };
  const replay = await createOrReplay(docRef, legacyRecord, body, idemKey);
  if (replay) return replay;
  return NextResponse.json({ success: true, inspectionId: docRef.id, judgment, record: { id: docRef.id, ...legacyRecord } }, { status: 201 });
}
