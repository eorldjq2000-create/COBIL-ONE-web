import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';

export interface TemplateLine {
  account_code: string;
  account_name?: string;
  side: 'debit' | 'credit';
  memo?: string;
}

export interface StoredTemplate {
  id: string;
  name: string;
  description?: string;
  lines: TemplateLine[];
  created_at?: string;
  updated_at?: string;
}

type AuthResult =
  | { ok: false; res: NextResponse }
  | { ok: true; cc: string; db: ReturnType<typeof getAdminDb> };

async function authorize(req: NextRequest, perm: 'canViewFinance' | 'canWriteFinance'): Promise<AuthResult> {
  const auth = await verifyUser(req);
  if (auth.error || !auth.userData?.company_code) {
    return { ok: false, res: NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 }) };
  }
  const { uid, userData } = auth;
  const cc = userData.company_code;
  const db = getAdminDb();
  const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
  const allowed = isMasterOrAdmin || (perm === 'canViewFinance'
    ? await checkViewPermission(uid, cc, perm, db, userData)
    : await checkWritePermission(uid, cc, perm, db));
  if (!allowed) {
    return { ok: false, res: NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 }) };
  }
  return { ok: true, cc, db };
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authorize(req, 'canViewFinance');
    if (!auth.ok) return auth.res;

    const configRef = auth.db.collection('Companies').doc(auth.cc).collection('config').doc('accounting');
    const snap = await configRef.get();
    const data = snap.data();
    const templates: StoredTemplate[] = snap.exists && Array.isArray(data?.journal_templates)
      ? data.journal_templates
      : [];

    return NextResponse.json({ templates }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authorize(req, 'canWriteFinance');
    if (!auth.ok) return auth.res;

    const body = await req.json().catch(() => ({}));
    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    if (!rawName || rawName.length > 40) {
      return NextResponse.json({ error: '템플릿 이름은 1~40자 이내여야 합니다.' }, { status: 400 });
    }

    if (!Array.isArray(body.lines) || body.lines.length < 1 || body.lines.length > 20) {
      return NextResponse.json({ error: '분개 라인은 1~20개 사이여야 합니다.' }, { status: 400 });
    }

    const cleanLines: TemplateLine[] = [];
    for (const line of body.lines) {
      const code = typeof line.account_code === 'string' ? line.account_code.trim() : '';
      if (!code) return NextResponse.json({ error: '유효한 계정코드가 필요합니다.' }, { status: 400 });
      const side = line.side === 'debit' || line.side === 'credit' ? line.side : null;
      if (!side) return NextResponse.json({ error: '차대 구분은 debit 또는 credit 이어야 합니다.' }, { status: 400 });
      cleanLines.push({
        account_code: code,
        account_name: typeof line.account_name === 'string' ? line.account_name.trim() : '',
        side,
        memo: typeof line.memo === 'string' ? line.memo.trim() : '',
      });
    }

    const configRef = auth.db.collection('Companies').doc(auth.cc).collection('config').doc('accounting');

    const result = await auth.db.runTransaction(async (transaction) => {
      const snap = await transaction.get(configRef);
      const data = snap.data();
      const existing: StoredTemplate[] = snap.exists && Array.isArray(data?.journal_templates)
        ? data.journal_templates
        : [];

      const idx = existing.findIndex((t) => t.name === rawName);
      let targetId: string;
      let nextTemplates: StoredTemplate[];

      if (idx >= 0) {
        targetId = existing[idx].id || crypto.randomUUID();
        const updated: StoredTemplate = {
          id: targetId,
          name: rawName,
          ...(typeof body.description === 'string' && body.description.trim()
            ? { description: body.description.trim() } : {}),
          lines: cleanLines,
          created_at: existing[idx].created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        nextTemplates = [...existing];
        nextTemplates[idx] = updated;
      } else {
        if (existing.length >= 50) throw new Error('LIMIT_EXCEEDED');
        targetId = crypto.randomUUID();
        const created: StoredTemplate = {
          id: targetId,
          name: rawName,
          ...(typeof body.description === 'string' && body.description.trim()
            ? { description: body.description.trim() } : {}),
          lines: cleanLines,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        nextTemplates = [...existing, created];
      }

      transaction.set(
        configRef,
        { journal_templates: nextTemplates, updated_at: FieldValue.serverTimestamp() },
        { merge: true }
      );
      return { id: targetId };
    });

    return NextResponse.json({ success: true, id: result.id });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'LIMIT_EXCEEDED') {
      return NextResponse.json({ error: '템플릿은 최대 50개까지 저장할 수 있습니다.' }, { status: 400 });
    }
    const msg = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await authorize(req, 'canWriteFinance');
    if (!auth.ok) return auth.res;

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: '삭제할 템플릿 ID가 필요합니다.' }, { status: 400 });

    const configRef = auth.db.collection('Companies').doc(auth.cc).collection('config').doc('accounting');

    await auth.db.runTransaction(async (transaction) => {
      const snap = await transaction.get(configRef);
      const data = snap.data();
      const existing: StoredTemplate[] = snap.exists && Array.isArray(data?.journal_templates)
        ? data.journal_templates
        : [];
      const filtered = existing.filter((t) => t.id !== id);
      transaction.set(
        configRef,
        { journal_templates: filtered, updated_at: FieldValue.serverTimestamp() },
        { merge: true }
      );
    });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
