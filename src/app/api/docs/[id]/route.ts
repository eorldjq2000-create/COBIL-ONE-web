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
import { assertDocTransition, DocTransitionError } from '@/lib/docs/docTransitions';
import { DocFolder, DocumentStatus } from '@/lib/docs/docTypes';
import { recordDocAudit } from '@/services/docs/docAuditService';

const PatchDocSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  tags: z.array(z.string().trim().max(20)).max(10).optional(),
  status: z.enum(['ACTIVE', 'ARCHIVED', 'DELETED']).optional(),
  legal_hold: z.boolean().optional(),
  ai_indexable: z.boolean().optional(),
  retention_until: z.string().nullable().optional(),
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

    const rl = await checkRateLimit(`docs_patch:${auth.uid}`, DOC_RATE_LIMITS.UPDATE_DOC, 60);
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

    const folderDoc = await db.collection('Companies').doc(cc).collection('DocFolders').doc(docData?.folder_id).get();
    const user = {
      uid: auth.uid,
      role: auth.userData.role,
      permission_level: auth.userData.permission_level,
    };
    if (folderDoc.exists) {
      const folderData = { id: folderDoc.id, ...(folderDoc.data() as any) } as DocFolder;
      if (!canAccessFolder(user, folderData).canWrite) {
        return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
      }
    }

    const body = await req.json().catch(() => null);
    const parsed = PatchDocSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
    }

    const updates: Record<string, any> = { updated_at: FieldValue.serverTimestamp() };
    const currentLegalHold = Boolean(docData?.legal_hold);

    if (parsed.data.status && parsed.data.status !== docData?.status) {
      try {
        assertDocTransition(docData?.status as DocumentStatus, parsed.data.status, currentLegalHold);
        updates.status = parsed.data.status;
      } catch (tErr) {
        if (tErr instanceof DocTransitionError) {
          return NextResponse.json({ error: tErr.code }, { status: 409 });
        }
        return NextResponse.json({ error: 'INVALID_STATUS' }, { status: 409 });
      }
    }

    if (parsed.data.title !== undefined) updates.title = parsed.data.title;
    if (parsed.data.description !== undefined) updates.description = parsed.data.description;
    if (parsed.data.tags !== undefined) updates.tags = parsed.data.tags;
    if (parsed.data.legal_hold !== undefined) updates.legal_hold = parsed.data.legal_hold;
    if (parsed.data.ai_indexable !== undefined) updates.ai_indexable = parsed.data.ai_indexable;
    if (parsed.data.retention_until !== undefined) updates.retention_until = parsed.data.retention_until;

    if (parsed.data.title !== undefined || parsed.data.tags !== undefined) {
      const title = parsed.data.title ?? docData?.title ?? '';
      const tags = parsed.data.tags ?? docData?.tags ?? [];
      updates.search_tokens = generateDocSearchTokens(title, tags);
    }

    await docRef.update(updates);

    const auditAction =
      parsed.data.legal_hold !== undefined
        ? 'DOC_LEGAL_HOLD'
        : parsed.data.status === 'ARCHIVED'
        ? 'DOC_ARCHIVE'
        : 'DOC_FOLDER_UPDATE';

    await recordDocAudit({
      company_code: cc,
      branchCode: auth.userData.branch_code || auth.userData.branch,
      uid: auth.uid,
      name: auth.userData.name || auth.userData.user_name,
      rank: auth.userData.rank,
      action: auditAction,
      documentId: id,
      metadata: updates,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[API Doc PATCH Error]', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}

export async function DELETE(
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

    const rl = await checkRateLimit(`docs_del:${auth.uid}`, DOC_RATE_LIMITS.DELETE_DOC, 60);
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

    if (docData?.legal_hold === true) {
      return NextResponse.json({ error: 'LEGAL_HOLD' }, { status: 409 });
    }

    const folderDoc = await db.collection('Companies').doc(cc).collection('DocFolders').doc(docData?.folder_id).get();
    const user = {
      uid: auth.uid,
      role: auth.userData.role,
      permission_level: auth.userData.permission_level,
    };
    if (folderDoc.exists) {
      const folderData = { id: folderDoc.id, ...(folderDoc.data() as any) } as DocFolder;
      if (!canAccessFolder(user, folderData).canWrite) {
        return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
      }
    }

    await docRef.update({
      status: 'DELETED',
      deleted_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });

    await recordDocAudit({
      company_code: cc,
      branchCode: auth.userData.branch_code || auth.userData.branch,
      uid: auth.uid,
      name: auth.userData.name || auth.userData.user_name,
      rank: auth.userData.rank,
      action: 'DOC_DELETE',
      documentId: id,
      metadata: { previous_status: docData?.status },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[API Doc DELETE Error]', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
