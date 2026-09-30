export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { qmsDenied } from '@/lib/qms/qmsPermission';

const createInstrumentSchema = z.object({
  code: z.string().trim().min(1, '관리번호는 필수입니다.'),
  name: z.string().trim().min(1, '계측기명은 필수입니다.'),
  model: z.string().trim().optional().default(''),
  serial: z.string().trim().optional().default(''),
  location: z.string().trim().optional().default(''),
  intervalMonths: z.number().int().min(1).max(60),
});

const patchInstrumentSchema = z.object({
  id: z.string().min(1, '계측기 ID는 필수입니다.'),
  name: z.string().trim().min(1).optional(),
  model: z.string().trim().optional(),
  serial: z.string().trim().optional(),
  location: z.string().trim().optional(),
  intervalMonths: z.number().int().min(1).max(60).optional(),
  status: z.enum(['active', 'retired', 'out_of_service']).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: '인증에 실패했습니다.' }, { status: authResult.status });
    }
    const { company_code } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: '회사 코드가 누락되었습니다.' }, { status: 401 });
    }
    { const d = await qmsDenied(authResult.uid, authResult.userData, 'view'); if (d) return d; }

    const adminDb = getAdminDb();
    const collRef = adminDb.collection('Companies').doc(company_code).collection('qms_instruments');
    const statusParam = req.nextUrl.searchParams.get('status');

    let query: FirebaseFirestore.Query = collRef;
    if (statusParam === 'active' || statusParam === 'retired') {
      query = query.where('status', '==', statusParam);
    }

    const snapshot = await query.get();
    const instruments = snapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        lastCalibratedAt: data.lastCalibratedAt ? data.lastCalibratedAt.toDate?.() || data.lastCalibratedAt : null,
        nextDueAt: data.nextDueAt ? data.nextDueAt.toDate?.() || data.nextDueAt : null,
        created_at: data.created_at ? data.created_at.toDate?.() || data.created_at : null,
        updated_at: data.updated_at ? data.updated_at.toDate?.() || data.updated_at : null,
      };
    });

    instruments.sort((a, b) => {
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return timeB - timeA;
    });

    return NextResponse.json({ success: true, instruments });
  } catch {
    return NextResponse.json({ error: '계측기 목록 조회 중 오류가 발생했습니다.' }, { status: 500 });
  }
}

export function normalizeCode(code: string): string {
  return code
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_-]/g, '_')
    .replace(/-+/g, '-')
    .replace(/_+/g, '_')
    .replace(/^[-_]+|[-_]+$/g, '');
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: '인증에 실패했습니다.' }, { status: authResult.status });
    }
    const { company_code, role } = authResult.userData;
    const uid = authResult.uid;
    if (!company_code) {
      return NextResponse.json({ error: '회사 코드가 누락되었습니다.' }, { status: 401 });
    }

    if (role !== 'master') {
      return NextResponse.json({ error: '계측기 등록 권한이 없습니다.' }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const parsed = createInstrumentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '입력 파라미터가 올바르지 않습니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const collRef = adminDb.collection('Companies').doc(company_code).collection('qms_instruments');

    const id = normalizeCode(parsed.data.code);
    if (!id) {
      return NextResponse.json({ error: '관리번호에 영문·숫자가 1자 이상 필요합니다.' }, { status: 400 });
    }
    const docRef = collRef.doc(id);
    const now = new Date();
    const newRecord = {
      code: parsed.data.code,
      name: parsed.data.name,
      model: parsed.data.model || null,
      serial: parsed.data.serial || null,
      location: parsed.data.location || null,
      intervalMonths: parsed.data.intervalMonths,
      lastCalibratedAt: null,
      nextDueAt: null,
      status: 'active' as const,
      created_at: now,
      updated_at: now,
      createdBy: uid,
    };

    await docRef.create(newRecord);
    return NextResponse.json({ success: true, instrument: { id: docRef.id, ...newRecord } }, { status: 201 });
  } catch (err: any) {
    const code = err?.code;
    const str = String(err);
    if (
      code === 6 ||
      code === 'already-exists' ||
      code === 'ALREADY_EXISTS' ||
      str.includes('already exists') ||
      str.includes('ALREADY_EXISTS')
    ) {
      return NextResponse.json({ error: '이미 등록된 계측기 관리번호입니다.' }, { status: 409 });
    }
    return NextResponse.json({ error: '계측기 등록 중 오류가 발생했습니다.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: '인증에 실패했습니다.' }, { status: authResult.status });
    }
    const { company_code, role } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: '회사 코드가 누락되었습니다.' }, { status: 401 });
    }

    if (role !== 'master') {
      return NextResponse.json({ error: '계측기 수정 권한이 없습니다.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    if ('code' in body) {
      return NextResponse.json({ error: '관리번호는 수정할 수 없습니다.' }, { status: 400 });
    }

    const parsed = patchInstrumentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '입력 파라미터가 올바르지 않습니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const docRef = adminDb.collection('Companies').doc(company_code).collection('qms_instruments').doc(parsed.data.id);
    const snap = await docRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: '해당 계측기를 찾을 수 없습니다.' }, { status: 404 });
    }

    const updatePayload: Record<string, any> = {
      updated_at: new Date(),
    };
    if (parsed.data.name !== undefined) updatePayload.name = parsed.data.name;
    if (parsed.data.model !== undefined) updatePayload.model = parsed.data.model || null;
    if (parsed.data.serial !== undefined) updatePayload.serial = parsed.data.serial || null;
    if (parsed.data.location !== undefined) updatePayload.location = parsed.data.location || null;
    if (parsed.data.intervalMonths !== undefined) updatePayload.intervalMonths = parsed.data.intervalMonths;
    if (parsed.data.status !== undefined) updatePayload.status = parsed.data.status;

    await docRef.update(updatePayload);
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: '계측기 수정 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
