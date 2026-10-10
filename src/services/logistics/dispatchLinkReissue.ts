import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { toKstDateString } from '@/lib/kst';
import { err } from '@/services/logistics/dispatchSheets';
import { parseDriverInput, resolveDriver } from '@/services/logistics/dispatchDriverInput';
import {
  createDriverLinkInTx,
  readDriverLinkInTx,
  revokeDriverLinkInTx,
} from '@/services/logistics/driverLinks';
import { reissueQuota, buildDriverLinkUrl } from '@/lib/dispatch/driverLinkDoc';
import { sendLinkSms } from '@/services/logistics/driverLinkSms';
import { logAuditAction } from '@/utils/auditLogger';
import type { SmsMode } from '@/lib/sms/smsMode';
import type { SmsProvider } from '@/lib/sms/sendSms';

export interface ReissueDriverLinkDeps {
  mode: 'SMS' | 'COPY';
  baseUrl: string;
  smsMode: SmsMode;
  provider?: SmsProvider;
  now?: Date;
}

export type ReissueDriverLinkResult =
  | { id: string; mode: 'SMS'; sms: 'SENT' | 'FAILED'; sms_code?: string }
  | { id: string; mode: 'COPY'; link_url: string };

const ALLOWED_KEYS = ['driver_id', 'driver'];

export async function reissueDriverLink(
  db: any,
  cc: string,
  id: string,
  input: any,
  actor: { uid: string; userData: any },
  deps: ReissueDriverLinkDeps
): Promise<ReissueDriverLinkResult> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw err('요청 본문 형식이 올바르지 않습니다.', 400, 'INVALID_BODY');
  }
  for (const k of Object.keys(input)) {
    if (!ALLOWED_KEYS.includes(k)) {
      throw err(`알 수 없는 필드가 포함되어 있습니다: ${k}`, 400, 'UNKNOWN_FIELD');
    }
  }

  const parsedDriver = parseDriverInput(input);
  const nowDate = deps.now ? deps.now : new Date();
  const nowMs = nowDate.getTime();

  let newDriverRef: any = null;
  if (parsedDriver.source === 'NEW' && parsedDriver.save) {
    newDriverRef = db.collection('Companies').doc(cc).collection('Drivers').doc();
  }

  const txRes = await db.runTransaction(async (tx: any) => {
    const sheetRef = db.collection('Companies').doc(cc).collection('DispatchSheets').doc(id);
    const sheetSnap = await tx.get(sheetRef);

    const switchOn = await readBranchSwitch(db, cc);

    let oldLink: any = null;
    if (sheetSnap.exists) {
      const sData = sheetSnap.data();
      if (typeof sData.driver_link_id === 'string') {
        oldLink = await readDriverLinkInTx(tx, db, sData.driver_link_id);
      }
    }

    let driverSnap: any = null;
    if (parsedDriver.source === 'ID') {
      const dRef = db.collection('Companies').doc(cc).collection('Drivers').doc(parsedDriver.driver_id);
      driverSnap = await tx.get(dRef);
    }

    if (!sheetSnap.exists) {
      throw err('배차표를 찾을 수 없습니다.', 404, 'SHEET_NOT_FOUND');
    }
    const sheetData = sheetSnap.data();
    if (!canSeeDoc(actor.userData, switchOn, sheetData, actor.uid)) {
      throw err('배차표를 찾을 수 없습니다.', 404, 'SHEET_NOT_FOUND');
    }
    if (sheetData.status !== 'RELEASED') {
      throw err('출발 상태의 배차표만 링크를 재발급할 수 있습니다.', 409, 'INVALID_STATUS');
    }
    if (!oldLink || !sheetData.driver_link_id || typeof sheetData.driver_link_id !== 'string') {
      throw err('기존 기사 링크가 없습니다.', 409, 'NO_LINK');
    }

    const quota = reissueQuota(sheetData, toKstDateString(nowDate));
    if (!quota.allowed) {
      throw err('오늘 재발급 한도를 넘었습니다.', 429, 'REISSUE_LIMIT');
    }

    const resolved = resolveDriver(parsedDriver, {
      driverSnap,
      sheet: sheetData,
      switchOn,
      actor,
      newDriverRef,
      nowDate,
    });

    revokeDriverLinkInTx(tx, oldLink, {
      reason: 'REISSUE',
      uid: actor.uid,
      nowMs,
    });

    const { linkId, token } = createDriverLinkInTx(tx, db, {
      cc,
      sheetId: id,
      date: sheetData.date,
      driverName: resolved.driver_snapshot.name,
      driverPhone: resolved.driver_snapshot.phone,
      uid: actor.uid,
      nowMs,
    });

    const updateFields: Record<string, any> = {
      driver_link_id: linkId,
      sms_failed_at: null,
      link_reissue_day: quota.day,
      link_reissue_count: quota.count,
      updated_at: nowDate,
      updated_by: actor.uid,
    };
    if (parsedDriver.source === 'ID' || parsedDriver.source === 'NEW') {
      updateFields.driver_id = resolved.driver_id;
      updateFields.driver_snapshot = resolved.driver_snapshot;
    }
    tx.update(sheetRef, updateFields);

    if (resolved.create) {
      tx.set(resolved.create.ref, resolved.create.data);
    }

    const uData = actor.userData;
    const branchCode = uData && uData.branch_code ? uData.branch_code : 'HQ';
    const auditName = uData && (uData.name || uData.user_name) ? (uData.name || uData.user_name) : '관리자';
    const auditRank = uData && uData.position_name ? uData.position_name : '사원';

    logAuditAction(tx, db, {
      company_code: cc,
      branchCode,
      uid: actor.uid,
      name: auditName,
      rank: auditRank,
      module: 'Dispatch',
      action: 'UPDATE',
      documentId: id,
      beforeData: { driver_link_id: sheetData.driver_link_id },
      afterData: { driver_link_id: linkId, mode: deps.mode },
    });

    const stops = Array.isArray(sheetData.stops) ? sheetData.stops : [];
    return {
      linkId,
      token,
      driverPhone: resolved.driver_snapshot.phone,
      date: sheetData.date,
      stopCount: stops.length,
    };
  });

  if (deps.mode === 'SMS') {
    const smsRes = await sendLinkSms(
      db,
      {
        cc,
        sheetId: id,
        linkId: txRes.linkId,
        token: txRes.token,
        driverPhone: txRes.driverPhone,
        date: txRes.date,
        stopCount: txRes.stopCount,
        uid: actor.uid,
        baseUrl: deps.baseUrl,
      },
      { mode: deps.smsMode, provider: deps.provider, now: nowDate }
    );

    if (smsRes.sms === 'SENT') {
      return { id, mode: 'SMS', sms: 'SENT' };
    }
    return { id, mode: 'SMS', sms: 'FAILED', sms_code: smsRes.code };
  }

  const link_url = buildDriverLinkUrl(deps.baseUrl, txRes.token);
  return { id, mode: 'COPY', link_url };
}
