import type { RedactionResult, RedactionSummary } from './types';

const RRN_REGEX = /\b\d{6}-[1-4]\d{6}\b/g;
const RRN_NO_HYPHEN = /\b\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[1-4]\d{6}\b/g;
const BANK_ACCOUNT_REGEX = /\b\d{3,6}-\d{2,6}-\d{3,6}\b/g;
const CARD_REGEX = /\b(?:\d{4}-){3}\d{4}\b/g;
const PHONE_REGEX = /\b01[016789]-\d{3,4}-\d{4}\b/g;
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

export function redactPrompt(raw: string): RedactionResult {
  let text = raw;
  const summary: RedactionSummary = {
    rrn_count: 0,
    account_count: 0,
    card_count: 0,
    phone_count: 0,
    email_count: 0,
  };

  const rrnMatches = (text.match(RRN_REGEX) || []).length + (text.match(RRN_NO_HYPHEN) || []).length;
  const accountMatches = (text.match(BANK_ACCOUNT_REGEX) || []).length;
  const cardMatches = (text.match(CARD_REGEX) || []).length;
  const phoneMatches = (text.match(PHONE_REGEX) || []).length;
  const emailMatches = (text.match(EMAIL_REGEX) || []).length;

  summary.rrn_count = rrnMatches;
  summary.account_count = accountMatches;
  summary.card_count = cardMatches;
  summary.phone_count = phoneMatches;
  summary.email_count = emailMatches;

  const hasProhibitedPii = rrnMatches > 0 || accountMatches > 0;

  text = text.replace(RRN_REGEX, '[주민번호 마스킹]');
  text = text.replace(RRN_NO_HYPHEN, '[주민번호 마스킹]');
  text = text.replace(BANK_ACCOUNT_REGEX, '[계좌번호 마스킹]');
  text = text.replace(CARD_REGEX, '[카드번호 마스킹]');
  text = text.replace(PHONE_REGEX, '[전화번호 마스킹]');
  text = text.replace(EMAIL_REGEX, '[이메일 마스킹]');

  return {
    sanitizedPrompt: text,
    redactionSummary: summary,
    hasProhibitedPii,
  };
}

export function containsProhibitedRawPii(raw: string): boolean {
  return RRN_REGEX.test(raw) || RRN_NO_HYPHEN.test(raw) || BANK_ACCOUNT_REGEX.test(raw);
}
