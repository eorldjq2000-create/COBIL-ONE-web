import crypto from 'node:crypto';
import { DateLike, kstDateStringAfterDays, toKstDate } from '@/lib/kst';

export interface PriceNoticeRecord {
  status: string;
  to_amount: number;
  sent_on: string;
  target_charge_on?: string;
}

export interface PlanRenewalChargeParams {
  locked: number;
  current: number;
  notice?: PriceNoticeRecord | null;
  chargeOn: string;
}

export type RenewalChargePlan =
  | { action: 'CHARGE'; amount: number; updatedLockedAmount: number; reason: 'CURRENT_LEQ_LOCKED' | 'PRICE_INCREASE_CONSENTED' | 'PRICE_INCREASE_NO_NOTICE' }
  | { action: 'END_NO_CONSENT'; reason: 'PRICE_INCREASE_NOT_CONSENTED' };

export function isNotice30DaysPrior(sentOn: string, chargeOn: string): boolean {
  const chargeDate = toKstDate(chargeOn);
  if (!chargeDate) return false;
  const expectedSentOn = kstDateStringAfterDays(-30, chargeDate);
  return sentOn === expectedSentOn;
}

export function planRenewalCharge({
  locked,
  current,
  notice,
  chargeOn,
}: PlanRenewalChargeParams): RenewalChargePlan {
  if (current <= locked) {
    return {
      action: 'CHARGE',
      amount: current,
      updatedLockedAmount: current,
      reason: 'CURRENT_LEQ_LOCKED',
    };
  }

  // current > locked
  if (notice && isNotice30DaysPrior(notice.sent_on, chargeOn)) {
    if (notice.status === 'CONSENTED') {
      const agreedAmount = Math.min(current, Number(notice.to_amount));
      return {
        action: 'CHARGE',
        amount: agreedAmount,
        updatedLockedAmount: agreedAmount,
        reason: 'PRICE_INCREASE_CONSENTED',
      };
    }
    // 고지는 나갔으나 동의가 없거나 거절됨 -> END_NO_CONSENT
    return {
      action: 'END_NO_CONSENT',
      reason: 'PRICE_INCREASE_NOT_CONSENTED',
    };
  }

  // 고지가 없거나 늦었으면 종전 금액 청구
  return {
    action: 'CHARGE',
    amount: locked,
    updatedLockedAmount: locked,
    reason: 'PRICE_INCREASE_NO_NOTICE',
  };
}

export function shouldSendPriceNotice(
  today: string,
  nextChargeOn: string,
  current: number,
  locked: number,
  existingNotice?: unknown
): boolean {
  if (current <= locked) return false;
  if (Boolean(existingNotice)) return false;
  const chargeDate = toKstDate(nextChargeOn);
  if (!chargeDate) return false;
  const targetDate = kstDateStringAfterDays(-30, chargeDate);
  return today === targetDate;
}

export function shouldSendPreNotice(
  today: string,
  nextChargeOn: string,
  preNoticeDays: number,
  preNoticeFor?: string
): boolean {
  if (preNoticeFor === nextChargeOn) return false;
  const chargeDate = toKstDate(nextChargeOn);
  if (!chargeDate) return false;
  const targetDate = kstDateStringAfterDays(-preNoticeDays, chargeDate);
  return today === targetDate;
}

export function renewalPaymentId(
  company_code: string,
  periodKey: string,
  attempt: number
): string {
  const hash16 = crypto.createHash('sha256').update(company_code).digest('hex').slice(0, 16);
  const cleanPeriod = String(periodKey).replace(/[^0-9]/g, '');
  return `renew_${hash16}_${cleanPeriod}_${attempt}`;
}

export function nextChargeOn(endDate: DateLike, leadDays: number): string {
  const end = toKstDate(endDate);
  if (!end) return '';
  return kstDateStringAfterDays(-leadDays, end);
}
