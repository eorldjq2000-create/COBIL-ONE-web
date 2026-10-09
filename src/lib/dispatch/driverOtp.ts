import { createHmac, randomBytes } from 'crypto';
import { toKstDateString } from '../kst';

export const OTP_CODE_VALID_MS = 5 * 60 * 1000;
export const OTP_RESEND_INTERVAL_MS = 60 * 1000;
export const OTP_PENDING_TIMEOUT_MS = 30 * 1000;
export const OTP_MAX_ATTEMPTS_PER_CODE = 5;
export const OTP_MAX_FAILURES_LOCK = 10;
export const OTP_LINK_DAILY_LIMIT = 5;
export const OTP_PHONE_DAILY_LIMIT = 10;

export interface DriverLinkOtpState {
  state?: string;
  otp_state?: 'PENDING' | 'SENT' | 'FAILED' | null;
  otp_attempt_id?: string | null;
  otp_hash?: string | null;
  otp_created_at?: number | null; otp_sent_at?: number | null; otp_expires_at?: number | null; otp_last_sent_at?: number | null;
  otp_sends?: number; otp_send_day?: string | null;
  otp_failed_attempts?: number; otp_fail_count?: number;
  token_consumed_at?: number | null; pre_epoch?: number;
  [key: string]: unknown;
}

export interface DriverPhoneCounter {
  count?: number;
  day?: string;
  [key: string]: unknown;
}

export type OtpSendDecision = 'ALLOWED' | 'ALREADY_SENT' | 'TOO_SOON' | 'LINK_DAILY_LIMIT' | 'PHONE_DAILY_LIMIT' | 'LOCKED' | 'OTP_SENDING';

export type EvaluateOtpSendResult =
  | {
      allowed: true;
      decision: 'ALLOWED';
      attemptId: string;
      phoneIncrement: number;
      linkSendsIncrement: number;
      nextLinkState: {
        otp_state: 'PENDING'; otp_attempt_id: string; otp_created_at: number;
        otp_last_sent_at: number; otp_sends: number; otp_send_day: string;
        otp_failed_attempts: number; otp_hash: null; otp_expires_at: null;
      };
    }
  | { allowed: false; decision: Exclude<OtpSendDecision, 'ALLOWED'>; reason: Exclude<OtpSendDecision, 'ALLOWED'> };

export type EvaluateOtpResultOutcome =
  | { updated: true; nextLinkState: Partial<DriverLinkOtpState>; phoneDecrement?: number }
  | { updated: false; reason: 'STALE' };

export type EvaluateOtpAttemptResult =
  | {
      success: true;
      nextLinkState: {
        token_consumed_at: number; pre_epoch: number;
        otp_state: null; otp_hash: null; otp_expires_at: null; otp_failed_attempts: number;
      };
    }
  | {
      success: false;
      reason: 'LOCKED' | 'OTP_NOT_SENT' | 'EXPIRED' | 'CODE_INVALIDATED' | 'WRONG_CODE';
      remainingAttempts?: number;
      nextLinkState?: Partial<DriverLinkOtpState>;
    };

export function hashOtp(secret: string, code: string): string {
  return createHmac('sha256', secret).update(code).digest('hex');
}

export function evaluateOtpSend(
  link: DriverLinkOtpState,
  phoneCounter: DriverPhoneCounter | null | undefined,
  nowMs: number
): EvaluateOtpSendResult {
  if (link.state === 'LOCKED' || (link.otp_fail_count ?? 0) >= OTP_MAX_FAILURES_LOCK) {
    return { allowed: false, decision: 'LOCKED', reason: 'LOCKED' };
  }
  const todayKst = toKstDateString(new Date(nowMs));
  const currentLinkSends = link.otp_send_day === todayKst ? (link.otp_sends ?? 0) : 0;
  if (currentLinkSends >= OTP_LINK_DAILY_LIMIT) {
    return { allowed: false, decision: 'LINK_DAILY_LIMIT', reason: 'LINK_DAILY_LIMIT' };
  }
  const phoneSends = (phoneCounter && (!phoneCounter.day || phoneCounter.day === todayKst)) ? (phoneCounter.count ?? 0) : 0;
  if (phoneSends >= OTP_PHONE_DAILY_LIMIT) {
    return { allowed: false, decision: 'PHONE_DAILY_LIMIT', reason: 'PHONE_DAILY_LIMIT' };
  }
  if (link.otp_state === 'SENT' && link.otp_expires_at && nowMs < link.otp_expires_at && link.otp_hash) {
    return { allowed: false, decision: 'ALREADY_SENT', reason: 'ALREADY_SENT' };
  }
  if (link.otp_state === 'PENDING') {
    if (link.otp_created_at && nowMs - link.otp_created_at < OTP_PENDING_TIMEOUT_MS) {
      return { allowed: false, decision: 'OTP_SENDING', reason: 'OTP_SENDING' };
    }
  } else if (link.otp_state !== 'FAILED') {
    if (typeof link.otp_last_sent_at === 'number' && nowMs - link.otp_last_sent_at < OTP_RESEND_INTERVAL_MS) {
      return { allowed: false, decision: 'TOO_SOON', reason: 'TOO_SOON' };
    }
  }

  const attemptId = randomBytes(16).toString('hex');
  const nextLinkState = {
    otp_state: 'PENDING' as const, otp_attempt_id: attemptId, otp_created_at: nowMs,
    otp_last_sent_at: nowMs, otp_sends: currentLinkSends + 1, otp_send_day: todayKst,
    otp_failed_attempts: 0, otp_hash: null, otp_expires_at: null,
  };
  return { allowed: true, decision: 'ALLOWED', attemptId, phoneIncrement: 1, linkSendsIncrement: 1, nextLinkState };
}

export function evaluateOtpResult(
  link: DriverLinkOtpState,
  attemptId: string,
  result: 'SENT' | 'FAILED',
  nowMs: number,
  otpHash?: string
): EvaluateOtpResultOutcome {
  if (link.otp_attempt_id !== attemptId) return { updated: false, reason: 'STALE' };
  if (result === 'SENT') {
    return {
      updated: true,
      nextLinkState: {
        otp_state: 'SENT',
        otp_sent_at: nowMs,
        otp_expires_at: nowMs + OTP_CODE_VALID_MS,
        ...(otpHash ? { otp_hash: otpHash } : {}),
      },
    };
  }
  const todayKst = toKstDateString(new Date(nowMs));
  const currentLinkSends = link.otp_send_day === todayKst ? (link.otp_sends ?? 0) : 0;
  return {
    updated: true,
    phoneDecrement: -1,
    nextLinkState: {
      otp_state: 'FAILED',
      otp_hash: null,
      otp_expires_at: null,
      otp_last_sent_at: null,
      otp_sends: Math.max(0, currentLinkSends - 1),
    },
  };
}

export function evaluateOtpAttempt(
  link: DriverLinkOtpState,
  codeHashEquals: boolean,
  nowMs: number
): EvaluateOtpAttemptResult {
  if (link.state === 'LOCKED' || (link.otp_fail_count ?? 0) >= OTP_MAX_FAILURES_LOCK) {
    return { success: false, reason: 'LOCKED', nextLinkState: { state: 'LOCKED' } };
  }
  if (link.otp_state === 'PENDING') return { success: false, reason: 'OTP_NOT_SENT' };
  if (!link.otp_expires_at || nowMs > link.otp_expires_at || !link.otp_hash || link.otp_state !== 'SENT') {
    return { success: false, reason: 'EXPIRED' };
  }
  if ((link.otp_failed_attempts ?? 0) >= OTP_MAX_ATTEMPTS_PER_CODE) {
    return { success: false, reason: 'CODE_INVALIDATED', nextLinkState: { otp_hash: null, otp_expires_at: null } };
  }
  if (codeHashEquals) {
    return {
      success: true,
      nextLinkState: {
        token_consumed_at: nowMs, pre_epoch: (link.pre_epoch ?? 0) + 1,
        otp_state: null, otp_hash: null, otp_expires_at: null, otp_failed_attempts: 0,
      },
    };
  }
  const newFailedAttempts = (link.otp_failed_attempts ?? 0) + 1;
  const newFailCount = (link.otp_fail_count ?? 0) + 1;
  if (newFailCount >= OTP_MAX_FAILURES_LOCK) {
    return {
      success: false, reason: 'LOCKED',
      nextLinkState: { state: 'LOCKED', otp_fail_count: newFailCount, otp_failed_attempts: newFailedAttempts, otp_hash: null, otp_expires_at: null },
    };
  }
  if (newFailedAttempts >= OTP_MAX_ATTEMPTS_PER_CODE) {
    return {
      success: false, reason: 'CODE_INVALIDATED',
      nextLinkState: { otp_fail_count: newFailCount, otp_failed_attempts: newFailedAttempts, otp_hash: null, otp_expires_at: null },
    };
  }
  return {
    success: false, reason: 'WRONG_CODE', remainingAttempts: OTP_MAX_ATTEMPTS_PER_CODE - newFailedAttempts,
    nextLinkState: { otp_fail_count: newFailCount, otp_failed_attempts: newFailedAttempts },
  };
}
