import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkRateLimit } from '@/lib/rateLimit';
import { DOC_RATE_LIMITS } from '@/lib/docs/docConstants';
import { canAccessFolder } from '@/lib/docs/docAccess';
import { isDocLibraryOpen } from '@/lib/docs/docFeatureFlag';
import { presignDocDownload } from '@/lib/docs/docStorage';
import { DocFolder } from '@/lib/docs/docTypes';
import { recordDocAudit } from '@/services/docs/docAuditService';
import { verifyAndResolveLink } from '@/services/docs/docLinkService';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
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

    const rl = await checkRateLimit(`docs_download:${auth.uid}`, DOC_RATE_LIMITS.DOWNLOAD, 60);
    if (!rl.success) {
      return NextResponse.json({ error: 'RATE_LIMIT_EXCEEDED' }, { status: 429 });
    }

    const { id } = await params;
    const docRef = db.collection('Companies').doc(cc).collection('Documents').doc(id);
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const docData = docSnap.data();
    if (!docData || docData.status === 'DELETED') {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    // 1. LINK 문서인 경우: 원본 권한 재검증
    if (docData.kind === 'LINK_APPROVAL' || docData.kind === 'LINK_TRADE') {
      const linkType = docData.kind === 'LINK_APPROVAL' ? 'APPROVAL' : 'TRADE';
      const sourceId = docData.source_ref?.id;
      if (!sourceId) {
        return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
      }

      const linkResult = await verifyAndResolveLink(
        db,
        cc,
        { uid: auth.uid, userData: auth.userData },
        linkType,
        sourceId
      );

      if (!linkResult.ok || !linkResult.sourceUrl) {
        // 보안상 권한 없음도 404로 마스킹
        return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
      }

      await recordDocAudit({
        company_code: cc,
        branchCode: auth.userData.branch_code || auth.userData.branch,
        uid: auth.uid,
        name: auth.userData.name || auth.userData.user_name,
        rank: auth.userData.rank,
        action: 'DOC_DOWNLOAD',
        documentId: id,
        metadata: { kind: docData.kind, sourceId },
      });

      return NextResponse.json(
        { url: linkResult.sourceUrl, expires_in: 300, is_link: true },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 2. FILE 문서인 경우: 폴더 읽기 권한 검증
    const folderDoc = await db.collection('Companies').doc(cc).collection('DocFolders').doc(docData.folder_id).get();
    if (!folderDoc.exists) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const user = {
      uid: auth.uid,
      role: auth.userData.role,
      permission_level: auth.userData.permission_level,
      department: (auth.userData.department as string) || undefined,
      department_id: (auth.userData.department_id as string) || undefined,
      departments: (auth.userData.departments as string[]) || undefined,
    };
    const folderData = { id: folderDoc.id, ...(folderDoc.data() as any) } as DocFolder;
    if (!canAccessFolder(user, folderData).canRead) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    // 버전 번호 확인 (지정 버전 없으면 current_version)
    const { searchParams } = new URL(req.url);
    const vParam = searchParams.get('v');
    const versionNum = vParam ? parseInt(vParam, 10) : docData.current_version;

    if (!versionNum || versionNum < 1) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const versionDoc = await docRef.collection('Versions').doc(String(versionNum)).get();
    if (!versionDoc.exists) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const versionData = versionDoc.data();
    if (!versionData || versionData.state !== 'READY') {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const { download_url, expires_in } = await presignDocDownload(versionData.r2_key);

    await recordDocAudit({
      company_code: cc,
      branchCode: auth.userData.branch_code || auth.userData.branch,
      uid: auth.uid,
      name: auth.userData.name || auth.userData.user_name,
      rank: auth.userData.rank,
      action: 'DOC_DOWNLOAD',
      documentId: id,
      metadata: { version: versionNum, mime: versionData.mime },
    });

    return NextResponse.json(
      { url: download_url, expires_in },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[API Download GET Error]', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
