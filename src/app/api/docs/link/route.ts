import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkRateLimit } from '@/lib/rateLimit';
import { DOC_RATE_LIMITS } from '@/lib/docs/docConstants';
import { canAccessFolder } from '@/lib/docs/docAccess';
import { isDocLibraryOpen } from '@/lib/docs/docFeatureFlag';
import { generateDocSearchTokens } from '@/lib/docs/docTokens';
import { DocFolder } from '@/lib/docs/docTypes';
import { recordDocAudit } from '@/services/docs/docAuditService';
import { verifyAndResolveLink } from '@/services/docs/docLinkService';

const LinkDocSchema = z.object({
  folder_id: z.string().min(1),
  type: z.enum(['APPROVAL', 'TRADE']),
  source_id: z.string().min(1),
  title: z.string().trim().max(120).optional(),
});

export async function POST(req: NextRequest) {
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

    const rl = await checkRateLimit(`docs_link:${auth.uid}`, DOC_RATE_LIMITS.LINK_DOC, 60);
    if (!rl.success) {
      return NextResponse.json({ error: 'RATE_LIMIT_EXCEEDED' }, { status: 429 });
    }

    const body = await req.json().catch(() => null);
    const parsed = LinkDocSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
    }

    const { folder_id, type, source_id, title } = parsed.data;

    // 폴더 쓰기 권한 검사
    const folderDoc = await db.collection('Companies').doc(cc).collection('DocFolders').doc(folder_id).get();
    if (!folderDoc.exists) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const user = {
      uid: auth.uid,
      role: auth.userData.role,
      permission_level: auth.userData.permission_level,
    };
    const folderData = { id: folderDoc.id, ...(folderDoc.data() as any) } as DocFolder;
    if (!canAccessFolder(user, folderData).canWrite) {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    // 중복 연결 확인
    const docCol = db.collection('Companies').doc(cc).collection('Documents');
    const existingSnap = await docCol
      .where('folder_id', '==', folder_id)
      .where('source_ref.id', '==', source_id)
      .get();
    const alreadyLinked = existingSnap.docs.some((d) => d.data()?.status !== 'DELETED');
    if (alreadyLinked) {
      return NextResponse.json({ error: 'ALREADY_LINKED' }, { status: 409 });
    }

    // 원본 문서 존재 및 열람 권한 검증
    const linkResult = await verifyAndResolveLink(
      db,
      cc,
      { uid: auth.uid, userData: auth.userData },
      type,
      source_id
    );

    if (!linkResult.ok) {
      const code = linkResult.code === 'FORBIDDEN' ? 'FORBIDDEN' : 'SOURCE_NOT_FOUND';
      const status = code === 'FORBIDDEN' ? 403 : 404;
      return NextResponse.json({ error: code }, { status });
    }

    const finalTitle = title || linkResult.title || `${type} 연결 문서`;
    const newDocRef = docCol.doc();
    const kind = type === 'APPROVAL' ? 'LINK_APPROVAL' : 'LINK_TRADE';

    await newDocRef.set({
      folder_id,
      title: finalTitle,
      description: '',
      tags: [type.toLowerCase()],
      search_tokens: generateDocSearchTokens(finalTitle, [type.toLowerCase()]),
      kind,
      source_ref: { type, id: source_id },
      current_version: 1,
      mime: 'application/octet-stream',
      size_bytes: 0,
      ext: 'link',
      status: 'ACTIVE',
      legal_hold: false,
      retention_until: null,
      ai_indexable: false,
      text_status: 'NONE',
      created_by: auth.uid,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });

    await recordDocAudit({
      company_code: cc,
      branchCode: auth.userData.branch_code || auth.userData.branch,
      uid: auth.uid,
      name: auth.userData.name || auth.userData.user_name,
      rank: auth.userData.rank,
      action: 'DOC_LINK',
      documentId: newDocRef.id,
      metadata: { kind, source_id },
    });

    return NextResponse.json({ doc_id: newDocRef.id });
  } catch (err) {
    console.error('[API Link POST Error]', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
