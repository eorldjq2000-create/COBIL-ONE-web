import type { Firestore } from 'firebase-admin/firestore';
import type { NextRequest } from 'next/server';
import type { FilingFormDef } from '@/lib/hr/filing/forms';
import { getFormById } from '@/lib/hr/filing/forms';
import { getBatch } from './batchRead';
import { loadBatchSources, type DocumentFingerprint } from './batchDataLoader';
import { buildRowsForBatch, injectRrn, nonPiiPayloadHash } from './batchFileRows';
import { validateFiling } from '@/lib/hr/filing/validateFiling';
import { writeFilingXlsx } from '@/lib/hr/filing/writeXlsx';
import { writeFilingFixedWidth } from '@/lib/hr/filing/writeFixedWidth';
import type { writeEvent } from '@/lib/audit/accessLog';
import type { BatchActor } from '@/lib/hr/filing/batchInput';

export interface BatchFileDeps {
  nowMs?: number;
  writeEvent: typeof writeEvent;
  req?: Request | NextRequest;
}

export interface GenerateBatchFileResult {
  status: number;
  bytes?: Buffer;
  filename?: string;
  unverified?: boolean;
  error?: string;
  code?: string;
  errors?: unknown[];
}

function getSnapshotUpdateTime(snap: any): string {
  if (!snap?.exists) return '0';
  if (snap.updateTime) {
    return 'toMillis' in snap.updateTime ? String(snap.updateTime.toMillis()) : String(snap.updateTime);
  }
  const d = snap.data();
  return d?.updated_at ? String(d.updated_at) : d?.created_at ? String(d.created_at) : '0';
}

async function matchFingerprints(db: any, fingerprints: DocumentFingerprint[]): Promise<boolean> {
  for (let i = 0; i < fingerprints.length; i += 300) {
    const chunk = fingerprints.slice(i, i + 300);
    const snaps = await db.getAll(...chunk.map((fp) => db.doc(fp.path)));
    for (let j = 0; j < chunk.length; j++) {
      if (getSnapshotUpdateTime(snaps[j]) !== chunk[j].updateTime) return false;
    }
  }
  return true;
}

function buildFilename(form: FilingFormDef, batch: any, batchId: string): string {
  const ext = form.output.type === 'xlsx' ? 'xlsx' : 'txt';
  const periodOrYear = batch.period ? String(batch.period) : String(form.validFromYear);
  const formPart = form.id.replace(new RegExp(`^${form.agency}_`), '').replace(/_\d{4}$/, '') || form.kind;
  return `${form.agency}_${formPart}_${periodOrYear}_${batchId.slice(0, 6)}.${ext}`;
}

export async function generateBatchFile(
  db: Firestore | FirebaseFirestore.Firestore,
  actor: BatchActor,
  batchId: string,
  body: { rrn: Record<string, string> },
  deps: BatchFileDeps
): Promise<GenerateBatchFileResult> {
  const readRes = await getBatch(db, actor, batchId);
  if (readRes.status !== 200 || !readRes.data) return { status: readRes.status, error: readRes.error, code: readRes.code };
  const batch = readRes.data as any;
  if (batch.status === 'DISCARDED') return { status: 409, error: '폐기된 묶음입니다.', code: 'BATCH_DISCARDED' };

  const form = getFormById(batch.form_id);
  if (!form) return { status: 409, error: '서식을 찾을 수 없습니다.', code: 'FORM_NOT_AVAILABLE' };

  const periodYear = batch.period ? parseInt(String(batch.period).slice(0, 4), 10) : 0;
  if (periodYear > 0 && (periodYear < form.validFromYear || periodYear > form.validToYear)) {
    return { status: 409, error: '해당 연도 서식을 사용할 수 없습니다.', code: 'FORM_NOT_AVAILABLE' };
  }

  const rrnInput = body?.rrn ?? {};
  const includedUids = (batch.lines ?? []).filter((l: any) => !l.excluded).map((l: any) => String(l.uid));
  const includedUidSet = new Set(includedUids);
  const rrnKeys = Object.keys(rrnInput);

  if (rrnKeys.length > 450) return { status: 400, error: '주민번호는 최대 450개입니다.', code: 'TOO_MANY_RRNS' };
  for (const uid of rrnKeys) {
    if (!includedUidSet.has(uid)) return { status: 400, error: '묶음에 없는 대상자입니다.', code: 'RRN_UID_NOT_IN_BATCH' };
  }

  const cleanRrn: Record<string, string> = {};
  for (const [uid, rawVal] of Object.entries(rrnInput)) {
    if (typeof rawVal !== 'string') return { status: 400, error: '주민번호 형식이 올바르지 않습니다.', code: 'INVALID_RRN_FORMAT' };
    const clean = rawVal.replace(/-/g, '').trim();
    if (!/^\d{13}$/.test(clean)) return { status: 400, error: '주민번호는 13자리 숫자여야 합니다.', code: 'INVALID_RRN_FORMAT' };
    cleanRrn[uid] = clean;
  }

  let accessLogged = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    const sources = await loadBatchSources(db, actor.company_code, batch, form);
    const rows = buildRowsForBatch(form, batch, sources);
    const injectedRows = injectRrn(rows, cleanRrn);
    const validation = validateFiling(form, injectedRows, { skipRrn: false, nowMs: deps.nowMs });
    if (validation.errors.length > 0) {
      return { status: 422, error: '검증 오류가 있습니다.', code: 'FILING_HAS_ERRORS', errors: validation.errors };
    }

    const bytes = form.output.type === 'xlsx'
      ? await writeFilingXlsx(form, injectedRows, { unverifiedBanner: !form.verified })
      : writeFilingFixedWidth(form, injectedRows);

    if (!accessLogged) {
      try {
        const rawIp = deps.req && 'headers' in deps.req ? deps.req.headers.get('x-forwarded-for') : null;
        const ip = typeof rawIp === 'string' ? rawIp.split(',')[0].trim() : '127.0.0.1';
        await deps.writeEvent(
          actor.company_code,
          actor.uid,
          actor.userData as never,
          { t: deps.nowMs ?? Date.now(), k: 'DOWNLOAD', p: `/api/hr/filing/batches/${batchId}/file`, n: injectedRows.length, s: includedUids, ip, i: actor.uid },
          deps.req,
          { throwOnError: true }
        );
        accessLogged = true;
      } catch {
        return { status: 503, error: '접속기록 저장 실패로 다운로드가 중단되었습니다.', code: 'AUDIT_LOG_FAILED' };
      }
    }

    const isOutside = (fp: DocumentFingerprint) => sources.fingerprints.length > 400 && fp.path.includes('Payrolls');
    const outsideMatch = await matchFingerprints(db, sources.fingerprints.filter(isOutside));
    if (!outsideMatch) {
      if (attempt === 0) continue;
      return { status: 409, error: '원천 데이터가 변경되었습니다.', code: 'SOURCE_CHANGED' };
    }

    const insideFps = sources.fingerprints.filter((fp) => !isOutside(fp));
    try {
      await db.runTransaction(async (tx: any) => {
        const batchRef = db.collection('Companies').doc(actor.company_code).collection('FilingBatches').doc(batchId);
        const txBatchSnap = await tx.get(batchRef);
        if (!txBatchSnap.exists) throw new Error('BATCH_NOT_FOUND');
        const txBatchData = txBatchSnap.data();
        if (txBatchData.status === 'DISCARDED') throw new Error('BATCH_DISCARDED');

        for (const fp of insideFps) {
          const snap = await tx.get(db.doc(fp.path));
          if (getSnapshotUpdateTime(snap) !== fp.updateTime) throw new Error('FINGERPRINT_MISMATCH');
        }

        if (txBatchData.status !== 'FILED') {
          const genCount = (Number(txBatchData.generated_count) || 0) + 1;
          const hash = nonPiiPayloadHash(form, injectedRows);
          const now = deps.nowMs ?? Date.now();
          tx.update(batchRef, {
            status: 'GENERATED',
            generated_count: genCount,
            non_pii_payload_hash: hash,
            last_generated_at: now,
            last_generated_by: actor.uid,
            updated_at: now,
            updated_by: actor.uid,
          });
        }
      });
    } catch (txErr: any) {
      if (txErr?.message === 'FINGERPRINT_MISMATCH') {
        if (attempt === 0) continue;
        return { status: 409, error: '원천 데이터가 변경되었습니다.', code: 'SOURCE_CHANGED' };
      }
      if (txErr?.message === 'BATCH_DISCARDED') return { status: 409, error: '폐기된 묶음입니다.', code: 'BATCH_DISCARDED' };
      throw txErr;
    }

    return { status: 200, bytes, filename: buildFilename(form, batch, batchId), unverified: !form.verified };
  }
  return { status: 409, error: '원천 데이터가 변경되었습니다.', code: 'SOURCE_CHANGED' };
}
