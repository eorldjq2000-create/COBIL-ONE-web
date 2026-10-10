import type { SmsMode } from './smsMode';

export interface SmsMessage {
  to: string;
  body: string;
  idempotencyKey: string;
}

export type SmsProvider = (msg: SmsMessage) => Promise<{ ok: boolean }>;

export type SmsErrorCode =
  | 'SMS_PROVIDER_OFF'
  | 'SMS_INVALID_TARGET'
  | 'SMS_INVALID_MESSAGE'
  | 'SMS_SEND_FAILED'
  | 'SMS_TIMEOUT';

export type SmsSendResult =
  | { ok: true }
  | {
      ok: false;
      code: SmsErrorCode;
    };

export const SMS_TIMEOUT_MS = 5000;

const PHONE_REGEX = /^01[0-9]{8,9}$/;
const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_.:-]{1,200}$/;

export function validateSmsMessage(
  msg: SmsMessage
): 'SMS_INVALID_TARGET' | 'SMS_INVALID_MESSAGE' | null {
  if (!msg.to || !PHONE_REGEX.test(msg.to)) {
    return 'SMS_INVALID_TARGET';
  }
  if (
    !msg.body ||
    msg.body.length > 2000 ||
    !msg.idempotencyKey ||
    !IDEMPOTENCY_KEY_REGEX.test(msg.idempotencyKey)
  ) {
    return 'SMS_INVALID_MESSAGE';
  }
  return null;
}

function maskTarget(phone: string): string {
  if (phone.length === 11) {
    return `${phone.slice(0, 3)}****${phone.slice(7)}`;
  }
  return `${phone.slice(0, 3)}***${phone.slice(6)}`;
}

const defaultMockProvider: SmsProvider = async (msg: SmsMessage) => {
  const maskedPhone = maskTarget(msg.to);
  const textLength = msg.body.length;
  console.info('[sms:mock]', maskedPhone, textLength);
  return { ok: true };
};

export async function sendSms(
  msg: SmsMessage,
  deps: {
    mode: SmsMode;
    provider?: SmsProvider;
    timeoutMs?: number;
  }
): Promise<SmsSendResult> {
  if (deps.mode === 'off') {
    return { ok: false, code: 'SMS_PROVIDER_OFF' };
  }

  const validationCode = validateSmsMessage(msg);
  if (validationCode) {
    return { ok: false, code: validationCode };
  }

  const provider = deps.provider || defaultMockProvider;
  const timeoutLimit = deps.timeoutMs ?? SMS_TIMEOUT_MS;

  let timer: NodeJS.Timeout | null = null;
  try {
    const timeoutPromise = new Promise<{ ok: boolean; timedOut: true }>((resolve) => {
      timer = setTimeout(() => resolve({ ok: false, timedOut: true }), timeoutLimit);
    });

    const res = await Promise.race([provider(msg), timeoutPromise]);

    if ('timedOut' in res && res.timedOut) {
      return { ok: false, code: 'SMS_TIMEOUT' };
    }

    if (!res.ok) {
      console.error('[sms] provider error');
      return { ok: false, code: 'SMS_SEND_FAILED' };
    }

    return { ok: true };
  } catch {
    console.error('[sms] provider error');
    return { ok: false, code: 'SMS_SEND_FAILED' };
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
