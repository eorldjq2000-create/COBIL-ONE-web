import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { encryptEdiSecret, decryptEdiSecret } from '@/lib/scm/edi/ediSecret';
import { canEdiSettings } from './ediPermissions';
import { EdiServiceError, ActorContext } from './partnerService';
import { callRelay } from './relayClient';

const ALLOWED_TEST_CODES = [
  'OK', 'AUTH_FAILED', 'HOSTKEY_MISMATCH', 'PATH_NOT_FOUND',
  'NO_WRITE_PERMISSION', 'TIMEOUT', 'PRIVATE_IP_BLOCKED',
] as const;

export interface SecretInput {
  kind: 'password' | 'private_key';
  value: string;
}
export interface PutSecretOpts {
  secretKeyB64?: string;
  nowMs?: number;
}
export interface TestConnectionDeps {
  envSecretKeyB64?: string;
  relayUrl?: string;
  hmacSecret?: string;
  allowedHostsCsv?: string;
  fetchFn?: typeof fetch;
  nowMs?: number;
  nonceFn?: () => string;
  timeoutMs?: number;
}

function validateSecretPayload(input: SecretInput): void {
  if (input.kind === 'password') {
    if (typeof input.value !== 'string' || input.value.length < 1 || input.value.length > 256) {
      throw new EdiServiceError(400, 'INVALID_SECRET');
    }
    return;
  }
  if (input.kind === 'private_key') {
    if (typeof input.value !== 'string' || !input.value.trimStart().startsWith('-----BEGIN') || Buffer.byteLength(input.value, 'utf8') > 8192) {
      throw new EdiServiceError(400, 'INVALID_SECRET');
    }
    return;
  }
  throw new EdiServiceError(400, 'INVALID_SECRET');
}

export async function putSecret(
  db: Firestore | any,
  actor: ActorContext,
  partnerId: string,
  input: SecretInput,
  opts: PutSecretOpts
): Promise<{ has_secret: true; secret_set_at: number }> {
  if (!opts?.secretKeyB64) throw new EdiServiceError(503, 'EDI_SECRET_KEY_MISSING');
  validateSecretPayload(input);

  const enc = encryptEdiSecret(opts.secretKeyB64, input.value);
  const cc = actor.userData.company_code;
  const switchOn = await readBranchSwitch(db, cc);
  const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(partnerId);
  const secretRef = partnerRef.collection('Secrets').doc('sftp');
  const ts = opts.nowMs ?? Date.now();

  return db.runTransaction(async (tx: any) => {
    const pSnap = await tx.get(partnerRef);
    if (!pSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const partner = pSnap.data();
    if (partner.archived_at) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    if (!canSeeDoc(actor.userData, switchOn, partner, actor.uid)) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    if (!canEdiSettings(actor.userData)) throw new EdiServiceError(403, 'EDI_FORBIDDEN');

    tx.set(secretRef, { enc, kv: 1, kind: input.kind, set_at: ts, set_by: actor.uid });
    tx.update(partnerRef, {
      has_secret: true,
      secret_set_at: ts,
      rev: (partner.rev || 1) + 1,
      updated_at: ts,
      updated_by: actor.uid,
    });
    return { has_secret: true as const, secret_set_at: ts };
  });
}

export async function deleteSecret(
  db: Firestore | any,
  actor: ActorContext,
  partnerId: string,
  nowMs?: number
): Promise<{ has_secret: false; paused: boolean }> {
  const cc = actor.userData.company_code;
  const switchOn = await readBranchSwitch(db, cc);
  const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(partnerId);
  const secretRef = partnerRef.collection('Secrets').doc('sftp');
  const ts = nowMs ?? Date.now();

  return db.runTransaction(async (tx: any) => {
    const pSnap = await tx.get(partnerRef);
    if (!pSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const partner = pSnap.data();
    if (partner.archived_at) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    if (!canSeeDoc(actor.userData, switchOn, partner, actor.uid)) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    if (!canEdiSettings(actor.userData)) throw new EdiServiceError(403, 'EDI_FORBIDDEN');

    const isLive = partner.status === 'LIVE';
    const updates: Record<string, unknown> = {
      has_secret: false,
      rev: (partner.rev || 1) + 1,
      updated_at: ts,
      updated_by: actor.uid,
    };
    if (isLive) updates.status = 'PAUSED';

    tx.delete(secretRef);
    tx.update(partnerRef, updates);
    return { has_secret: false as const, paused: isLive };
  });
}

export async function testConnection(
  db: Firestore | any,
  actor: ActorContext,
  partnerId: string,
  deps?: TestConnectionDeps
): Promise<{ ok: boolean; code: string }> {
  const cc = actor.userData.company_code;
  const switchOn = await readBranchSwitch(db, cc);
  const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(partnerId);

  const pSnap = await partnerRef.get();
  if (!pSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  const partner = pSnap.data();
  if (partner.archived_at) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  if (!canSeeDoc(actor.userData, switchOn, partner, actor.uid)) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
  if (!canEdiSettings(actor.userData)) throw new EdiServiceError(403, 'EDI_FORBIDDEN');
  if (partner.transport !== 'SFTP') throw new EdiServiceError(400, 'NOT_SFTP');

  const globalApisSnap = await db.collection('system_config').doc('global_apis').get();
  const globalApis = globalApisSnap.exists ? globalApisSnap.data() : {};
  if (globalApis?.edi_relay_enabled !== true) throw new EdiServiceError(409, 'RELAY_DISABLED');

  const secretRef = partnerRef.collection('Secrets').doc('sftp');
  const sSnap = await secretRef.get();
  if (!sSnap.exists) throw new EdiServiceError(409, 'SECRET_MISSING');
  const secretDoc = sSnap.data();
  if (!secretDoc || !secretDoc.enc) throw new EdiServiceError(409, 'SECRET_MISSING');

  const secretKeyB64 = deps?.envSecretKeyB64 ?? process.env.EDI_SECRET_KEY;
  if (!secretKeyB64) throw new EdiServiceError(503, 'EDI_SECRET_KEY_MISSING');

  let secretPlain: string;
  try {
    secretPlain = decryptEdiSecret(secretKeyB64, secretDoc.enc);
  } catch {
    throw new EdiServiceError(500, 'SECRET_DECRYPTION_FAILED');
  }

  const relayUrl = deps?.relayUrl ?? globalApis?.edi_relay_url;
  const hmacSecret = deps?.hmacSecret ?? globalApis?.edi_relay_hmac_secret;
  const allowedHostsCsv = deps?.allowedHostsCsv ?? process.env.EDI_RELAY_ALLOWED_HOSTS;
  const sftp = partner.sftp || {};

  const conn = {
    host: sftp.host, port: sftp.port, user: sftp.user,
    path_in: sftp.path_in, path_out: sftp.path_out,
    host_key_sha256: sftp.host_key_sha256,
    kind: secretDoc.kind, secret: secretPlain,
  };

  const relayRes = await callRelay('/v1/test', { conn }, {
    relayUrl, hmacSecret, allowedHostsCsv,
    fetchFn: deps?.fetchFn, nowMs: deps?.nowMs,
    nonceFn: deps?.nonceFn, timeoutMs: deps?.timeoutMs,
  });

  if (!relayRes.ok) throw new EdiServiceError(502, 'RELAY_UNREACHABLE');

  const rawCode = relayRes.json?.code;
  const isValidCode = typeof rawCode === 'string' && (ALLOWED_TEST_CODES as readonly string[]).includes(rawCode);
  const finalCode = isValidCode ? rawCode : 'RELAY_BAD_RESPONSE';
  const finalOk = relayRes.json?.ok === true && finalCode === 'OK';
  const testAt = deps?.nowMs ?? Date.now();

  await db.runTransaction(async (tx: any) => {
    const freshSnap = await tx.get(partnerRef);
    if (!freshSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    tx.update(partnerRef, {
      last_test: { at: testAt, ok: finalOk, code: finalCode },
      updated_at: testAt,
      updated_by: actor.uid,
    });
  });

  return { ok: finalOk, code: finalCode };
}
