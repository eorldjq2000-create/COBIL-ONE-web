import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkRateLimit } from '@/lib/rateLimit';
import {
  ALLOWED_MIME_MAP,
  ALLOWED_MIMES,
  DOC_RATE_LIMITS,
  MAX_DOC_FILE_BYTES,
} from '@/lib/docs/docConstants';
import { canAccessFolder } from '@/lib/docs/docAccess';
import { isDocLibraryOpen } from '@/lib/docs/docFeatureFlag';
import { docVersionKey } from '@/lib/docs/docKeys';
import { isStorageConfigured, presignDocUpload } from '@/lib/docs/docStorage';
import { generateDocSearchTokens } from '@/lib/docs/docTokens';
import { DocFolder } from '@/lib/docs/docTypes';
import { checkQuotaAvailable } from '@/services/docs/docUsageService';

const UploadIntentSchema = z.object({
  folder_id: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  file_name: z.string().min(1),
  mime: z.string().min(1),
  size_bytes: z.number().int().positive(),
  doc_id: z.string().optional(),
  idempotency_key: z.string().uuid(),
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

    const rl = await checkRateLimit(`docs_upload_intent:${auth.uid}`, DOC_RATE_LIMITS.UPLOAD_INTENT, 60);
    if (!rl.success) {
      return NextResponse.json({ error: 'RATE_LIMIT_EXCEEDED' }, { status: 429 });
    }

    if (!isStorageConfigured()) {
      return NextResponse.json({ error: 'STORAGE_NOT_CONFIGURED' }, { status: 503 });
    }

    const body = await req.json().catch(() => null);
    const parsed = UploadIntentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
    }

    const { folder_id, title, mime, size_bytes, doc_id, idempotency_key } = parsed.data;

    // 멱등성 검사: 이미 생성된 인텐트가 있으면 즉시 반환
    const idemRef = db.collection('Companies').doc(cc).collection('System_Idempotency_Logs').doc(idempotency_key);
    const idemSnap = await idemRef.get();
    const idemData = idemSnap.data();
    if (idemSnap.exists && idemData?.response_data) {
      return NextResponse.json(idemData.response_data);
    }

    if (!ALLOWED_MIMES.has(mime.toLowerCase())) {
      return NextResponse.json({ error: 'UNSUPPORTED_TYPE' }, { status: 415 });
    }

    if (size_bytes > MAX_DOC_FILE_BYTES) {
      return NextResponse.json({ error: 'FILE_TOO_LARGE' }, { status: 413 });
    }

    // 용량 한도(5GB) 검사
    const quota = await checkQuotaAvailable(db, cc, size_bytes);
    if (!quota.allowed) {
      return NextResponse.json({ error: 'QUOTA_EXCEEDED' }, { status: 507 });
    }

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

    const docCol = db.collection('Companies').doc(cc).collection('Documents');
    let targetDocId = doc_id;
    let nextVersion = 1;
    let isNewDoc = false;

    if (doc_id) {
      const existingDoc = await docCol.doc(doc_id).get();
      if (!existingDoc.exists) {
        return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
      }
      const existingData = existingDoc.data();
      if (existingData?.status === 'DELETED') {
        return NextResponse.json({ error: 'INVALID_STATUS' }, { status: 409 });
      }
      nextVersion = (existingData?.current_version || 1) + 1;
    } else {
      isNewDoc = true;
      targetDocId = docCol.doc().id;
    }

    const ext = ALLOWED_MIME_MAP[mime.toLowerCase()] || 'bin';
    const r2Key = docVersionKey(cc, targetDocId!, nextVersion, ext);
    const { upload_url, expires_in } = await presignDocUpload(r2Key, mime, size_bytes);

    const batch = db.batch();
    const targetDocRef = docCol.doc(targetDocId!);

    if (isNewDoc) {
      batch.set(targetDocRef, {
        folder_id,
        title,
        description: '',
        tags: [],
        search_tokens: generateDocSearchTokens(title, []),
        kind: 'FILE',
        source_ref: null,
        current_version: 0,
        mime,
        size_bytes,
        ext,
        status: 'ACTIVE',
        legal_hold: false,
        retention_until: null,
        ai_indexable: false,
        text_status: 'NONE',
        created_by: auth.uid,
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
      });
    }

    const versionRef = targetDocRef.collection('Versions').doc(String(nextVersion));
    batch.set(versionRef, {
      version: nextVersion,
      r2_key: r2Key,
      mime,
      size_bytes,
      uploaded_by: auth.uid,
      uploaded_at: FieldValue.serverTimestamp(),
      state: 'PENDING',
    });

    const response_data = {
      doc_id: targetDocId,
      version: nextVersion,
      upload_url,
      expires_in,
    };

    batch.set(idemRef, {
      type: 'DOC_UPLOAD_INTENT',
      doc_id: targetDocId,
      version: nextVersion,
      response_data,
      created_at: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    return NextResponse.json(response_data);
  } catch (err) {
    console.error('[API Upload-Intent POST Error]', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
