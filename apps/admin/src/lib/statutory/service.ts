import crypto from 'crypto';
import { adminDb } from '@/lib/firebase-admin';
import { logAuditEvent, AdminSession } from '@/lib/auth/verifyAdmin';
import { validateStatutoryDraft } from './validation';
import type { StatutoryKind, StatutoryVersionDoc } from './types';

export const ALL_STATUTORY_KINDS: StatutoryKind[] = [
  'nps',
  'nhis',
  'ei',
  'ica',
  'min_wage',
  'income_tax_table',
  'year_end',
];

export async function listStatutoryVersions(
  kind: StatutoryKind,
  customDb?: any
): Promise<StatutoryVersionDoc[]> {
  const db = customDb || adminDb;
  const snap = await db
    .collection('StatutoryRates')
    .doc(kind)
    .collection('versions')
    .orderBy('effective_from', 'desc')
    .get();

  return snap.docs.map((d: any) => d.data() as StatutoryVersionDoc);
}

export async function publishStatutoryVersion(
  adminSession: AdminSession,
  body: unknown,
  customDb?: any
): Promise<{ success: boolean; error?: string; status?: number; version?: StatutoryVersionDoc }> {
  const validation = validateStatutoryDraft(body);
  if (!validation.valid || !validation.data) {
    return {
      success: false,
      error: `INVALID_DRAFT: ${validation.errors.join('; ')}`,
      status: 400,
    };
  }

  const { kind, effective_from, source_url, payload } = validation.data;
  const db = customDb || adminDb;
  const versionRef = db
    .collection('StatutoryRates')
    .doc(kind)
    .collection('versions')
    .doc(effective_from);

  const existing = await versionRef.get();
  if (existing.exists) {
    return {
      success: false,
      error: `VERSION_ALREADY_EXISTS: ${kind}의 ${effective_from} 버전은 이미 발행되어 변경할 수 없습니다.`,
      status: 409,
    };
  }

  const payloadString = JSON.stringify(payload);
  const sha256 = crypto.createHash('sha256').update(payloadString).digest('hex');

  const versionDoc: StatutoryVersionDoc = {
    effective_from,
    payload,
    source_url: source_url || '',
    published_by: adminSession.email || adminSession.uid,
    published_at: new Date().toISOString(),
    sha256,
  };

  await versionRef.set(versionDoc);

  await logAuditEvent('PUBLISH_STATUTORY_RATE', adminSession, {
    kind,
    effective_from,
    sha256,
    source_url: source_url || '',
  });

  return {
    success: true,
    version: versionDoc,
  };
}
