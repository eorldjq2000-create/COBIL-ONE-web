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

const PatchFolderSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  access: z
    .object({
      mode: z.enum(['ALL', 'MANAGERS', 'LIST']),
      departments: z.array(z.string()).optional(),
      uids: z.array(z.string()).optional(),
    })
    .optional(),
  managers: z.array(z.string()).optional(),
});

export async function PATCH(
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

    const rl = await checkRateLimit(`docs_patch_folder:${auth.uid}`, DOC_RATE_LIMITS.UPDATE_FOLDER, 60);
    if (!rl.success) {
      return NextResponse.json({ error: 'RATE_LIMIT_EXCEEDED' }, { status: 429 });
    }

    const { id } = await params;
    const colRef = db.collection('Companies').doc(cc).collection('DocFolders');
    const folderDoc = await colRef.doc(id).get();
    if (!folderDoc.exists) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }

    const folderData = { id: folderDoc.id, ...(folderDoc.data() as any) } as DocFolder;
    const user = {
      uid: auth.uid,
      role: auth.userData.role,
      permission_level: auth.userData.permission_level,
    };

    const perm = canAccessFolder(user, folderData);
    if (!perm.canWrite) {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const parsed = PatchFolderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
    }

    const { name, access, managers } = parsed.data;
    const updates: Record<string, any> = { updated_at: FieldValue.serverTimestamp() };

    if (access) {
      if (folderData.parent_id) {
        const parentDoc = await colRef.doc(folderData.parent_id).get();
        if (parentDoc.exists) {
          const parentData = parentDoc.data() as DocFolder;
          if (isAccessWiderThanParent(access as FolderAccess, parentData.access)) {
            return NextResponse.json({ error: 'ACCESS_WIDER_THAN_PARENT' }, { status: 409 });
          }
        }
      }
      updates.access = access;
    }

    if (name && name !== folderData.name) {
      const siblingsSnap = await colRef.where('parent_id', '==', folderData.parent_id).get();
      const nameTaken = siblingsSnap.docs.some(
        (d) => d.id !== id && (d.data()?.name || '').trim() === name
      );
      if (nameTaken) {
        return NextResponse.json({ error: 'NAME_TAKEN' }, { status: 409 });
      }
      updates.name = name;
    }

    if (Array.isArray(managers)) {
      updates.managers = Array.from(new Set(managers));
    }

    await colRef.doc(id).update(updates);

    await recordDocAudit({
      company_code: cc,
      branchCode: auth.userData.branch_code || auth.userData.branch,
      uid: auth.uid,
      name: auth.userData.name || auth.userData.user_name,
      rank: auth.userData.rank,
      action: 'DOC_FOLDER_UPDATE',
      documentId: id,
      metadata: updates,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[API Folder PATCH Error]', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
