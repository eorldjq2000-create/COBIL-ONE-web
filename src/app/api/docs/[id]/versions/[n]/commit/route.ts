import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkRateLimit } from '@/lib/rateLimit';
import { DOC_RATE_LIMITS } from '@/lib/docs/docConstants';
import { isDocLibraryOpen } from '@/lib/docs/docFeatureFlag';
import { validateFileHeader } from '@/lib/docs/docFileValidator';
import {
  deleteDocObject,
  headDocObject,
  readDocHeaderBytes,
} from '@/lib/docs/docStorage';
import { recordDocAudit } from '@/services/docs/docAuditService';
import { updateDocUsageTx } from '@/services/docs/docUsageService';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; n: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    const cc = auth.userData.company_code;
    const db = getAdminDb();

    if (!(await isDocLibraryOpen(db, cc))) {
      return NextResponse.json({ error: 'FEATURE_OFF' }, { status: 403 });
    }

    const rl = await checkRateLimit(`docs_commit:${auth.uid}`, DOC_RATE_LIMITS.COMMIT_VERSION, 60);
    if (!rl.success) {
      return NextResponse.json({ error: 'RATE_LIMIT_EXCEEDED' }, { status: 429 });
    }

    const { id, n } = await params;
    const versionNum = parseInt(n, 10);
    if (Number.isNaN(versionNum) || versionNum < 1) {
      return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
    }

    const docRef = db.collection('Companies').doc(cc).collection('Documents').doc(id);
    const versionRef = docRef.collection('Versions').doc(String(versionNum));

    const [docSnap, versionSnap] = await Promise.all([docRef.get(), versionRef.get()]);
    if (!docSnap.exists || !versionSnap.exists) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const versionData = versionSnap.data();
    if (!versionData || versionData.state !== 'PENDING') {
      return NextResponse.json({ error: 'INVALID_STATUS' }, { status: 409 });
    }

    const body = await req.json().catch(() => ({}));
    const sha256 = typeof body?.sha256 === 'string' ? body.sha256 : undefined;
    const r2Key = versionData.r2_key;

    // 1. R2 HEAD 객체 존재 및 크기 검증
    const head = await headDocObject(r2Key);
    if (!head.exists || head.contentLength !== versionData.size_bytes) {
      return NextResponse.json({ error: 'UPLOAD_MISSING' }, { status: 409 });
    }

    // 2. 앞 8KB 헤더 매직 넘버 검사
    const headerBytes = await readDocHeaderBytes(r2Key, 8192);
    if (!headerBytes || !validateFileHeader(headerBytes, versionData.mime)) {
      await deleteDocObject(r2Key);
      return NextResponse.json({ error: 'TYPE_MISMATCH' }, { status: 400 });
    }

    // 3. 트랜잭션: 버전 READY, 문서 current_version 갱신, 용량 증감
    const docData = docSnap.data();
    const isNewDoc = (docData?.current_version || 0) === 0;

    await db.runTransaction(async (t: any) => {
      t.update(versionRef, {
        state: 'READY',
        sha256: sha256 || null,
        confirmed_at: FieldValue.serverTimestamp(),
      });

      t.update(docRef, {
        current_version: versionNum,
        mime: versionData.mime,
        size_bytes: versionData.size_bytes,
        status: 'ACTIVE',
        updated_at: FieldValue.serverTimestamp(),
      });

      updateDocUsageTx(t, db, cc, versionData.size_bytes, isNewDoc ? 1 : 0);
    });

    await recordDocAudit({
      company_code: cc,
      branchCode: auth.userData.branch_code || auth.userData.branch,
      uid: auth.uid,
      name: auth.userData.name || auth.userData.user_name,
      rank: auth.userData.rank,
      action: 'DOC_UPLOAD',
      documentId: id,
      metadata: { version: versionNum, size_bytes: versionData.size_bytes, mime: versionData.mime },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[API Commit POST Error]', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
