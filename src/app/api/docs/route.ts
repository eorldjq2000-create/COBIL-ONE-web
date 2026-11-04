import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkRateLimit } from '@/lib/rateLimit';
import { DOC_RATE_LIMITS } from '@/lib/docs/docConstants';
import { canAccessFolder } from '@/lib/docs/docAccess';
import { isDocLibraryOpen } from '@/lib/docs/docFeatureFlag';
import { DocFolder, DocumentItem, DocumentStatus } from '@/lib/docs/docTypes';

function toMillis(ts: any): number {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'string') return new Date(ts).getTime();
  return 0;
}

export async function GET(req: NextRequest) {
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

    const rl = await checkRateLimit(`docs_get_list:${auth.uid}`, DOC_RATE_LIMITS.LIST_DOCS, 60);
    if (!rl.success) {
      return NextResponse.json({ error: 'RATE_LIMIT_EXCEEDED' }, { status: 429 });
    }

    const { searchParams } = new URL(req.url);
    const folderId = searchParams.get('folder');
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const statusParam = (searchParams.get('status') || 'ACTIVE').toUpperCase() as DocumentStatus;

    if (q && (q.length < 2 || q.length > 20)) {
      return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
    }

    const user = {
      uid: auth.uid,
      role: auth.userData.role,
      permission_level: auth.userData.permission_level,
      department: (auth.userData.department as string) || undefined,
      department_id: (auth.userData.department_id as string) || undefined,
      departments: (auth.userData.departments as string[]) || undefined,
    };

    const docCol = db.collection('Companies').doc(cc).collection('Documents');
    const folderCol = db.collection('Companies').doc(cc).collection('DocFolders');
    let rawDocs: FirebaseFirestore.QueryDocumentSnapshot[] = [];

    if (folderId) {
      const folderSnap = await folderCol.doc(folderId).get();
      if (!folderSnap.exists) {
        return NextResponse.json({ items: [], truncated: false });
      }
      const folderData = { id: folderSnap.id, ...(folderSnap.data() as any) } as DocFolder;
      if (!canAccessFolder(user, folderData).canRead) {
        return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
      }

      const qSnap = await docCol.where('folder_id', '==', folderId).get();
      rawDocs = qSnap.docs;
    } else if (q) {
      const qSnap = await docCol.where('search_tokens', 'array-contains', q).get();
      rawDocs = qSnap.docs;
    } else {
      const qSnap = await docCol.where('status', '==', statusParam).limit(300).get();
      rawDocs = qSnap.docs;
    }

    // 폴더 권한 확인 및 상태 필터링
    const folderCache = new Map<string, boolean>();
    const filtered: DocumentItem[] = [];

    for (const d of rawDocs) {
      const data = d.data();
      const docStatus = data.status || 'ACTIVE';
      if (docStatus !== statusParam) continue;

      const fId = data.folder_id;
      if (!folderCache.has(fId)) {
        const fSnap = await folderCol.doc(fId).get();
        if (fSnap.exists) {
          const fData = { id: fSnap.id, ...(fSnap.data() as any) } as DocFolder;
          folderCache.set(fId, canAccessFolder(user, fData).canRead);
        } else {
          folderCache.set(fId, false);
        }
      }

      if (folderCache.get(fId)) {
        filtered.push({
          id: d.id,
          ...(data as any),
          created_at: data.created_at?.toDate?.()?.toISOString() || null,
          updated_at: data.updated_at?.toDate?.()?.toISOString() || null,
        });
      }
    }

    // 메모리 정렬: updated_at 내림차순
    filtered.sort((a, b) => toMillis(b.updated_at) - toMillis(a.updated_at));

    const truncated = filtered.length > 100;
    const items = filtered.slice(0, 100);

    return NextResponse.json({ items, truncated });
  } catch (err) {
    console.error('[API Docs GET Error]', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
