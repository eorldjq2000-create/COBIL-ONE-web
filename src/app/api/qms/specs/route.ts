export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { qmsDenied } from '@/lib/qms/qmsPermission';
import { validateSpecMeta, validateSpecItems } from '@/lib/qms/qmsSpecValidator';
import type { QmsSpec } from '@/lib/qms/qmsSpecTypes';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code } = authResult.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    const d = await qmsDenied(authResult.uid, authResult.userData, 'view');
    if (d) return d;

    const { searchParams } = new URL(req.url);
    const specId = searchParams.get('specId');
    const itemKey = searchParams.get('item_key');
    const inspectionType = searchParams.get('inspection_type');
    const activeParam = searchParams.get('active');

    const adminDb = getAdminDb();
    const specsColl = adminDb.collection('Companies').doc(company_code).collection('qms_specs');

    if (specId) {
      const docSnap = await specsColl.doc(specId).get();
      if (!docSnap.exists) {
        return NextResponse.json({ error: 'Spec not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, spec: { id: docSnap.id, ...docSnap.data() } });
    }

    let query: FirebaseFirestore.Query = specsColl;
    if (itemKey) {
      query = specsColl.where('item_key', '==', itemKey).limit(500);
    } else {
      query = specsColl.limit(500);
    }

    const snap = await query.get();
    let items = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() } as QmsSpec));

    if (inspectionType) {
      items = items.filter((it) => it.inspection_type === inspectionType);
    }
    if (activeParam !== null) {
      const wantActive = activeParam === 'true';
      items = items.filter((it) => it.active === wantActive);
    }

    return NextResponse.json({ success: true, items });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid, user_name } = authResult.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    const d = await qmsDenied(authResult.uid, authResult.userData, 'write');
    if (d) return d;

    const body = await req.json();
    const metaCheck = validateSpecMeta(body);
    if (!metaCheck.valid) return NextResponse.json({ error: metaCheck.error }, { status: 400 });
    const itemsCheck = validateSpecItems(body.items);
    if (!itemsCheck.valid) return NextResponse.json({ error: itemsCheck.error }, { status: 400 });

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const specsColl = companyRef.collection('qms_specs');
    const newDocRef = specsColl.doc();

    const result = await adminDb.runTransaction(async (tx) => {
      const activeSnap = await tx.get(
        specsColl.where('item_key', '==', body.item_key.trim())
      );
      const activeDocs = activeSnap.docs.filter((doc) => {
        const data = doc.data();
        return data.active === true && data.inspection_type === body.inspection_type;
      });

      if (activeDocs.length > 1) {
        throw Object.assign(new Error('동일 품목·검사유형에 활성 규격이 2건 이상 존재합니다. 관리자 정리가 필요합니다.'), {
          status: 409,
          code: 'MULTIPLE_ACTIVE_SPECS',
        });
      }

      let version = 1;
      if (activeDocs.length === 1) {
        const currentActiveDoc = activeDocs[0];
        if (!body.supersedes) {
          throw Object.assign(new Error('이미 활성 기준서가 존재합니다. 새 버전을 등록하려면 이전 규격 ID(supersedes)를 지정하세요.'), {
            status: 409,
            code: 'SPEC_ALREADY_EXISTS',
            active_spec_id: currentActiveDoc.id,
          });
        }
        if (body.supersedes !== currentActiveDoc.id) {
          throw Object.assign(new Error('지정한 이전 규격이 현재 활성본과 일치하지 않습니다.'), {
            status: 409,
            code: 'SPEC_SUPERSEDED',
            active_spec_id: currentActiveDoc.id,
          });
        }
        if (!body.change_note || !body.change_note.trim()) {
          throw Object.assign(new Error('v2 이상 기준서는 변경 사유(change_note)가 필수입니다.'), {
            status: 400,
            code: 'CHANGE_NOTE_REQUIRED',
          });
        }

        version = Number(currentActiveDoc.data().version || 1) + 1;
        tx.update(currentActiveDoc.ref, {
          active: false,
          superseded_by: newDocRef.id,
          deactivated_by: uid,
          deactivated_at: new Date().toISOString(),
        });
      }

      const matchKeys = Array.from(new Set([body.item_key.trim(), ...(Array.isArray(body.match_keys) ? body.match_keys : [])])).filter(Boolean);

      const normalizedItems = body.items.map((it: any, idx: number) => ({
        item_no: Number(it.item_no ?? idx + 1),
        name: String(it.name).trim(),
        type: it.type,
        critical: Boolean(it.critical),
        unit: it.unit ? String(it.unit).trim() : null,
        method: it.method ? String(it.method).trim() : null,
        lower: typeof it.lower === 'number' ? it.lower : null,
        upper: typeof it.upper === 'number' ? it.upper : null,
        target: typeof it.target === 'number' ? it.target : null,
      }));

      const specRecord = {
        item_key: body.item_key.trim(),
        match_keys: matchKeys,
        item_name: body.item_name.trim(),
        inspection_type: body.inspection_type,
        version,
        active: true,
        supersedes: body.supersedes || null,
        superseded_by: null,
        aql_level: body.aql_level || 'II',
        aql_value: Number(body.aql_value || 2.5),
        items: normalizedItems,
        change_note: body.change_note?.trim() || '',
        created_by: uid,
        created_by_name: user_name || '검사원',
        created_at: new Date().toISOString(),
      };

      tx.set(newDocRef, specRecord);
      return { specId: newDocRef.id, version };
    });

    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error: unknown) {
    const err = error as { status?: number; code?: string; message?: string; active_spec_id?: string };
    const status = err.status && Number.isInteger(err.status) && err.status >= 400 && err.status <= 599 ? err.status : 500;
    return NextResponse.json({ error: err.message || 'Server error', code: err.code, active_spec_id: err.active_spec_id }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid } = authResult.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    const d = await qmsDenied(authResult.uid, authResult.userData, 'write');
    if (d) return d;

    const body = await req.json();
    const { specId, active } = body;
    if (!specId) return NextResponse.json({ error: 'specId는 필수입니다.' }, { status: 400 });

    const adminDb = getAdminDb();
    const docRef = adminDb.collection('Companies').doc(company_code).collection('qms_specs').doc(specId);
    const snap = await docRef.get();
    if (!snap.exists) return NextResponse.json({ error: 'Spec not found' }, { status: 404 });

    if (active === false) {
      if (snap.data()?.active === false) {
        return NextResponse.json({ success: true, specId, idempotent: true });
      }
      await docRef.update({
        active: false,
        deactivated_by: uid,
        deactivated_at: new Date().toISOString(),
      });
      return NextResponse.json({ success: true, specId });
    }

    return NextResponse.json({ error: '기준서의 활성화는 새 버전을 등록해야 합니다.' }, { status: 400 });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
