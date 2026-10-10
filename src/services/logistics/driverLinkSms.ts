import { buildDriverLinkUrl, buildDriverSmsBody } from '@/lib/dispatch/driverLinkDoc';
import { sendDriverSms } from '@/lib/sms/sendDriverSms';
import type { SmsMode } from '@/lib/sms/smsMode';
import type { SmsProvider } from '@/lib/sms/sendSms';

export interface SendLinkSmsInput {
  cc: string;
  sheetId: string;
  linkId: string;
  token: string;
  driverPhone: string;
  date: string;
  stopCount: number;
  uid: string;
  baseUrl: string;
}

export interface SendLinkSmsDeps {
  mode: SmsMode;
  provider?: SmsProvider;
  timeoutMs?: number;
  now?: Date;
}

export type SendLinkSmsResult =
  | { sms: 'SENT' }
  | { sms: 'FAILED'; code: string; status: number };

export async function sendLinkSms(
  db: any,
  input: SendLinkSmsInput,
  deps: SendLinkSmsDeps
): Promise<SendLinkSmsResult> {
  const compSnap = await db.collection('Companies').doc(input.cc).get();
  const compData = compSnap.exists ? compSnap.data() : null;
  const rawName = compData?.company_name;
  const companyName = typeof rawName === 'string' && rawName.trim().length > 0 ? rawName : input.cc;

  const url = buildDriverLinkUrl(input.baseUrl, input.token);
  const body = buildDriverSmsBody({
    companyName,
    date: input.date,
    stopCount: input.stopCount,
    url,
  });

  const now = deps.now || new Date();
  const res = await sendDriverSms(
    db,
    {
      cc: input.cc,
      uid: input.uid,
      to: input.driverPhone,
      body,
      idempotencyKey: `link_${input.linkId}`,
      now,
    },
    deps
  );

  if (res.ok) {
    return { sms: 'SENT' };
  }

  await markSmsFailedIfCurrent(db, input.cc, input.sheetId, input.linkId, now);
  return { sms: 'FAILED', code: res.code, status: res.status };
}

export async function markSmsFailedIfCurrent(
  db: any,
  cc: string,
  sheetId: string,
  linkId: string,
  now: Date
): Promise<void> {
  await db.runTransaction(async (tx: any) => {
    const sheetRef = db.collection('Companies').doc(cc).collection('DispatchSheets').doc(sheetId);
    const snap = await tx.get(sheetRef);
    if (snap.exists && snap.data()?.driver_link_id === linkId) {
      tx.update(sheetRef, { sms_failed_at: now });
    }
  });
}
