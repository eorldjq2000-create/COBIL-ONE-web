import crypto from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { decryptEdiSecret } from '@/lib/scm/edi/ediSecret';
import { callRelay, assertRelayAllowed, RelayCallDeps } from './relayClient';
import { EdiServiceError, ActorContext } from './partnerService';

export interface SendAsnDeps {
  nowMs?: number; sleepFn?: (ms: number) => Promise<void>; fetchFn?: typeof fetch;
  relayUrl?: string; hmacSecret?: string; allowedHostsCsv?: string; envSecretKeyB64?: string;
  timeoutMs?: number; env?: Record<string, string | undefined>;
}

export interface SendAsnResult {
  status: 'SENT' | 'FAILED'; attempts: number; error_code?: string; mock?: boolean;
}

export function isProductionServer(env?: Record<string, string | undefined>): boolean {
  const vEnv = env?.VERCEL_ENV ?? process.env.VERCEL_ENV;
  if (vEnv === 'production') return true;
  if (vEnv === 'preview' || vEnv === 'development') return false;
  return (env?.NODE_ENV ?? process.env.NODE_ENV) === 'production';
}

export async function sendAsn(
  db: Firestore | any,
  actor: ActorContext,
  docId: string,
  deps?: SendAsnDeps
): Promise<SendAsnResult> {
  const cc = actor.userData?.company_code || (actor as any).company_code;
  const switchOn = await readBranchSwitch(db, cc);
  const nowMs = deps?.nowMs ?? Date.now();

  const pre = await db.runTransaction(async (tx: any) => {
    const docRef = db.collection('Companies').doc(cc).collection('EdiDocuments').doc(docId);
    const docSnap = await tx.get(docRef);
    if (!docSnap.exists) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
    const doc = { id: docSnap.id, ...docSnap.data() };
    if (!canSeeDoc(actor.userData, switchOn, doc, actor.uid)) throw new EdiServiceError(404, 'DOCUMENT_NOT_FOUND');
    if (doc.direction !== 'OUT' || doc.doc_type !== '856') throw new EdiServiceError(400, 'INVALID_DOC_TYPE');
    if (doc.status === 'SENT' || doc.status === 'GIVE_UP') throw new EdiServiceError(409, doc.status === 'SENT' ? 'INVALID_STATUS' : 'GIVE_UP');

    if ((doc.attempts || 0) >= 10) {
      tx.update(docRef, { status: 'GIVE_UP', updated_at: nowMs, updated_by: actor.uid });
      if (doc.shipment_id) {
        const sRef = db.collection('Companies').doc(cc).collection('Shipments').doc(doc.shipment_id);
        tx.update(sRef, { 'edi_856.status': 'GIVE_UP', 'edi_856.at': nowMs, updated_at: nowMs });
      }
      return { giveUp: true };
    }

    const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(doc.partner_id);
    const partnerSnap = await tx.get(partnerRef);
    if (!partnerSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const partner = { id: partnerSnap.id, ...partnerSnap.data() };
    if (!canSeeDoc(actor.userData, switchOn, partner, actor.uid)) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    if (partner.status === 'PAUSED') throw new EdiServiceError(409, 'PARTNER_PAUSED');
    if (partner.transport === 'PORTAL') throw new EdiServiceError(400, 'USE_PORTAL_EXPORT');
    if (partner.transport === 'VAN' && isProductionServer(deps?.env)) {
      throw new EdiServiceError(409, 'VAN_NOT_AVAILABLE');
    }

    if (doc.status === 'SENDING' && typeof doc.lease_until === 'number' && doc.lease_until > nowMs) {
      throw new EdiServiceError(409, 'SEND_IN_PROGRESS');
    }
    const expiredSending = doc.status === 'SENDING' && (typeof doc.lease_until !== 'number' || doc.lease_until <= nowMs);
    if (doc.status !== 'GENERATED' && doc.status !== 'FAILED' && !expiredSending) {
      throw new EdiServiceError(409, 'INVALID_STATUS');
    }

    const rawSnap = await tx.get(docRef.collection('Payload').doc('raw'));
    const rawText = rawSnap.exists ? (rawSnap.data()?.text || '') : '';
    let sftpConn: any = null;

    if (partner.transport === 'SFTP') {
      const gSnap = await tx.get(db.collection('system_config').doc('global_apis'));
      const globalApis = gSnap.exists ? gSnap.data() : {};
      if (globalApis?.edi_relay_enabled !== true) throw new EdiServiceError(409, 'RELAY_DISABLED');

      const sSnap = await tx.get(partnerRef.collection('Secrets').doc('sftp'));
      if (!sSnap.exists || !sSnap.data()?.enc) throw new EdiServiceError(409, 'SECRET_MISSING');
      const secretDoc = sSnap.data();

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
      assertRelayAllowed(relayUrl, allowedHostsCsv);

      const sftp = partner.sftp || {};
      const remotePath = (partner.status === 'TEST' && partner.mapping?.path_out_test)
        ? partner.mapping.path_out_test : (sftp.path_out || '/');
      sftpConn = {
        conn: {
          host: sftp.host, port: sftp.port, user: sftp.user, path: remotePath,
          host_key_sha256: sftp.host_key_sha256, kind: secretDoc.kind, secret: secretPlain,
        },
        relayUrl, hmacSecret, allowedHostsCsv,
      };
    }

    const nextAttempts = (doc.attempts || 0) + 1;
    tx.update(docRef, { status: 'SENDING', attempts: nextAttempts, lease_until: nowMs + 120000, updated_at: nowMs, updated_by: actor.uid });
    return { doc, partner, rawText, nextAttempts, sftpConn };
  });
  if (pre?.giveUp) throw new EdiServiceError(409, 'GIVE_UP');

  const { doc, partner, rawText, nextAttempts, sftpConn } = pre;
  const filename = `${partner.receiver_id}_856_${String(doc.control_no?.isa || '').padStart(9, '0')}.edi`;
  let sendSuccess = false;
  let successCode = 'SENT';
  let errorCode = '';
  let mockReceipt: any = null;

  if (cc?.startsWith('DEMO-')) {
    sendSuccess = true;
    successCode = 'SENT';
    mockReceipt = { filename, sha256: 'demo-sha256', at: nowMs };
  } else if (partner.transport === 'SFTP') {
    const content_b64 = Buffer.from(rawText, 'utf8').toString('base64');
    const sha256 = crypto.createHash('sha256').update(rawText, 'utf8').digest('hex');
    const callDeps: RelayCallDeps = {
      relayUrl: sftpConn.relayUrl, hmacSecret: sftpConn.hmacSecret, allowedHostsCsv: sftpConn.allowedHostsCsv,
      fetchFn: deps?.fetchFn, nowMs, timeoutMs: deps?.timeoutMs,
    };
    let relayRes = await callRelay('/v1/send', { conn: sftpConn.conn, filename, content_b64, sha256 }, callDeps);
    if (!relayRes.ok) {
      const sleepFn = deps?.sleepFn ?? ((ms: number) => new Promise((res) => setTimeout(res, ms)));
      await sleepFn(2000);
      relayRes = await callRelay('/v1/send', { conn: sftpConn.conn, filename, content_b64, sha256 }, callDeps);
    }
    if (!relayRes.ok) {
      sendSuccess = false;
      errorCode = 'RELAY_UNREACHABLE';
    } else {
      const resCode = relayRes.json?.code;
      if (resCode === 'SENT' || resCode === 'ALREADY_EXISTS') {
        sendSuccess = true;
        successCode = resCode;
      } else {
        sendSuccess = false;
        errorCode = typeof resCode === 'string' ? resCode : 'RELAY_SEND_FAILED';
      }
    }
  } else if (partner.transport === 'VAN') {
    const sha256 = doc.payload_sha256 || crypto.createHash('sha256').update(rawText, 'utf8').digest('hex');
    sendSuccess = true;
    mockReceipt = { filename, sha256, at: nowMs };
  }

  await db.runTransaction(async (tx: any) => {
    const docRef = db.collection('Companies').doc(cc).collection('EdiDocuments').doc(docId);
    await tx.get(docRef);
    let sRef: any = null;
    if (doc.shipment_id) {
      sRef = db.collection('Companies').doc(cc).collection('Shipments').doc(doc.shipment_id);
      await tx.get(sRef);
    }

    if (sendSuccess) {
      const sentVia = cc?.startsWith('DEMO-') ? 'DEMO_MOCK' : partner.transport === 'VAN' ? 'VAN_MOCK' : 'SFTP';
      const upData: any = {
        status: 'SENT', sent_at: nowMs, sent_via: sentVia,
        last_response: { code: successCode }, updated_at: nowMs, updated_by: actor.uid,
      };
      if (partner.transport === 'VAN' || cc?.startsWith('DEMO-')) {
        upData.mock = true;
        upData.mock_receipt = mockReceipt;
      }
      tx.update(docRef, upData);
      if (sRef) tx.update(sRef, { 'edi_856.status': 'SENT', 'edi_856.at': nowMs, updated_at: nowMs });
    } else {
      tx.update(docRef, {
        status: 'FAILED', last_error: { code: errorCode, message: errorCode.slice(0, 100) },
        updated_at: nowMs, updated_by: actor.uid,
      });
      if (sRef) tx.update(sRef, { 'edi_856.status': 'FAILED', 'edi_856.at': nowMs, updated_at: nowMs });
    }
  });

  return { status: sendSuccess ? 'SENT' : 'FAILED', attempts: nextAttempts, ...(sendSuccess && (partner.transport === 'VAN' || cc?.startsWith('DEMO-')) ? { mock: true } : {}), ...(sendSuccess ? {} : { error_code: errorCode }) };
}
