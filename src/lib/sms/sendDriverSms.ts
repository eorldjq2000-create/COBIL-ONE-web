import { reserveUsage, refundUsage } from '@/services/usage/meteredUsage';
import { writeUsageExtras } from '@/services/usage/usageMonthly';
import { usageMonthId } from '@/lib/usage/usageFeatures';
import { err } from '@/services/logistics/dispatchSheets';
import { sendSms, validateSmsMessage, type SmsProvider, type SmsSendResult, type SmsErrorCode } from './sendSms';
import type { SmsMode } from './smsMode';

export interface SendDriverSmsInput {
  cc: string;
  uid: string;
  to: string;
  body: string;
  idempotencyKey: string;
  now?: Date;
}

export interface SendDriverSmsDeps {
  mode: SmsMode;
  provider?: SmsProvider;
  timeoutMs?: number;
}

export type SendDriverSmsSuccess = {
  ok: true;
  usage: 'COUNT_ONLY' | 'INCLUDED' | 'COIN';
};

export type SendDriverSmsFailure = {
  ok: false;
  code:
    | SmsErrorCode
    | 'INSUFFICIENT_COINS'
    | 'DUPLICATE_KEY';
  status: number;
};

export type SendDriverSmsResult = SendDriverSmsSuccess | SendDriverSmsFailure;

const UNIT_KEY_REGEX = /^[A-Za-z0-9_.:-]{1,200}$/;

export async function sendDriverSms(
  db: any,
  input: SendDriverSmsInput,
  deps: SendDriverSmsDeps
): Promise<SendDriverSmsResult> {
  // 1) idempotencyKey 유효성 (unitKey 정규식)
  if (!input.idempotencyKey || typeof input.idempotencyKey !== 'string' || !UNIT_KEY_REGEX.test(input.idempotencyKey)) {
    throw err('SMS_KEY_INVALID', 400);
  }

  // 2) mode 'off' -> 503 (사용량/코인 변화 0)
  if (deps.mode === 'off') {
    return { ok: false, code: 'SMS_PROVIDER_OFF', status: 503 };
  }

  // 3) validateSmsMessage 검증 실패 시 400 (사용량 0)
  const validationCode = validateSmsMessage({
    to: input.to,
    body: input.body,
    idempotencyKey: input.idempotencyKey,
  });
  if (validationCode) {
    return { ok: false, code: validationCode, status: 400 };
  }

  // 4) reserveUsage
  const now = input.now || new Date();
  let usageRes;
  try {
    usageRes = await reserveUsage(db, {
      cc: input.cc,
      feature: 'sms_driver',
      unitKey: input.idempotencyKey,
      uid: input.uid,
      now,
    });
  } catch (e: any) {
    if (e?.code === 'INSUFFICIENT_TOKENS') {
      return { ok: false, code: 'INSUFFICIENT_COINS', status: 402 };
    }
    throw e;
  }

  if (usageRes.replay === true) {
    return { ok: false, code: 'DUPLICATE_KEY', status: 409 };
  }

  if (usageRes.mode === 'TRIAL' || usageRes.mode === 'NEEDS_CONSENT') {
    throw new Error('USAGE_MODE_UNEXPECTED');
  }

  // 5) sendSms
  const sendRes = await sendSms(
    { to: input.to, body: input.body, idempotencyKey: input.idempotencyKey },
    deps
  );

  if (sendRes.ok) {
    return { ok: true, usage: usageRes.mode as 'COUNT_ONLY' | 'INCLUDED' | 'COIN' };
  }

  // 6) 실패 시 환불 및 extras 기록
  try {
    await refundUsage(
      db,
      { cc: input.cc, feature: 'sms_driver', unitKey: input.idempotencyKey },
      { uid: input.uid, description: '배차 기사 문자 발송 실패 환불' }
    );
    await db.runTransaction(async (t: any) => {
      writeUsageExtras(
        t,
        db,
        { cc: input.cc, feature: 'sms_driver', month: usageMonthId(now) },
        { failed: 1 }
      );
    });
  } catch (refundErr) {
    console.error('[sms] usage refund failed');
    throw refundErr;
  }

  const status = sendRes.code === 'SMS_TIMEOUT' ? 504 : 502;
  return { ok: false, code: sendRes.code, status };
}
