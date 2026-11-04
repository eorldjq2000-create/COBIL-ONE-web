import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkRateLimit } from '@/lib/rateLimit';
import { DOC_RATE_LIMITS } from '@/lib/docs/docConstants';
import { canAccessFolder, isAccessWiderThanParent } from '@/lib/docs/docAccess';
import { isDocLibraryOpen } from '@/lib/docs/docFeatureFlag';
import { DocFolder, FolderAccess } from '@/lib/docs/docTypes';
import { recordDocAudit } from '@/services/docs/docAuditService';

const CreateFolderSchema = z.object({
  name: z.string().trim().min(1).max(60),
  parent_id: z.string().nullable().optional(),
  access: z.object({
    mode: z.enum(['ALL', 'MANAGERS', 'LIST']),
    departments: z.array(z.string()).optional(),
    uids: z.array(z.string()).optional(),
  }),
  managers: z.array(z.string()).optional(),
});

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

    const rl = await checkRateLimit(`docs_get_folders:${auth.uid}`, DOC_RATE_LIMITS.GET_FOLDERS, 60);
    if (!rl.success) {
      return NextResponse.json({ error: 'RATE_LIMIT_EXCEEDED' }, { status: 429 });
    }

    const snap = await db.collection('Companies').doc(cc).collection('DocFolders').get();
    const user = {
      uid: auth.uid,
      role: auth.userData.role,
      permission_level: auth.userData.permission_level,
      department: (auth.userData.department as string) || undefined,
      department_id: (auth.userData.department_id as string) || undefined,
      departments: (auth.userData.departments as string[]) || undefined,
    };

    const folders: DocFolder[] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    const accessible = folders.filter((f) => canAccessFolder(user, f).canRead);

    return NextResponse.json({ items: accessible });
  } catch (err) {
    console.error('[API Folders GET Error]', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}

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

    const rl = await checkRateLimit(`docs_post_folders:${auth.uid}`, DOC_RATE_LIMITS.CREATE_FOLDER, 60);
    if (!rl.success) {
      return NextResponse.json({ error: 'RATE_LIMIT_EXCEEDED' }, { status: 429 });
    }

    const body = await req.json().catch(() => null);
    const parsed = CreateFolderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
    }

    const { name, parent_id, access, managers } = parsed.data;
    const user = {
      uid: auth.uid,
      role: auth.userData.role,
      permission_level: auth.userData.permission_level,
    };

    const colRef = db.collection('Companies').doc(cc).collection('DocFolders');
    let depth: 1 | 2 | 3 = 1;

    if (parent_id) {
      const parentSnap = await colRef.doc(parent_id).get();
      if (!parentSnap.exists) {
        return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
      }
      const parentData = { id: parentSnap.id, ...(parentSnap.data() as any) } as DocFolder;
      const perm = canAccessFolder(user, parentData);
      if (!perm.canWrite) {
        return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
      }

      if (parentData.depth >= 3) {
        return NextResponse.json({ error: 'TOO_DEEP' }, { status: 409 });
      }
      depth = (parentData.depth + 1) as 2 | 3;

      if (isAccessWiderThanParent(access as FolderAccess, parentData.access)) {
        return NextResponse.json({ error: 'ACCESS_WIDER_THAN_PARENT' }, { status: 409 });
      }
    } else {
      const isMasterOrAdmin = auth.userData.role === 'master' || auth.userData.role === 'admin';
      if (!isMasterOrAdmin && (auth.userData.permission_level || 0) < 7) {
        return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
      }
    }

    // 부모 폴더 내 이름 중복 검사
    const siblingsSnap = await colRef.where('parent_id', '==', parent_id ?? null).get();
    const nameTaken = siblingsSnap.docs.some((d) => (d.data()?.name || '').trim() === name);
    if (nameTaken) {
      return NextResponse.json({ error: 'NAME_TAKEN' }, { status: 409 });
    }

    const newDocRef = colRef.doc();
    const folderPayload = {
      name,
      parent_id: parent_id ?? null,
      depth,
      access,
      managers: Array.from(new Set([auth.uid, ...(managers || [])])),
      created_by: auth.uid,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    };

    await newDocRef.set(folderPayload);

    await recordDocAudit({
      company_code: cc,
      branchCode: auth.userData.branch_code || auth.userData.branch,
      uid: auth.uid,
      name: auth.userData.name || auth.userData.user_name,
      rank: auth.userData.rank,
      action: 'DOC_FOLDER_CREATE',
      documentId: newDocRef.id,
      metadata: { name, depth, parent_id: parent_id ?? null },
    });

    return NextResponse.json({ id: newDocRef.id });
  } catch (err) {
    console.error('[API Folders POST Error]', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
