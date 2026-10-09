import crypto from 'crypto';
import { PORTAL_EMAIL_MAX_LENGTH } from './portalConstants';

export class PortalError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number = 400) {
    super(message);
    this.name = 'PortalError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Normalizes portal email address according to §2-5.
 * Steps: trim whitespace -> NFKC normalization -> lowercase -> ASCII verification -> format check.
 * Rejects non-ASCII (Korean, Cyrillic homoglyphs, etc.), invalid format, or length > 254.
 * Does NOT strip dots or +tags (preserves user mailbox semantics).
 */
export function normalizePortalEmail(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new PortalError('Email must be a string', 'INVALID_EMAIL', 400);
  }

  const trimmed = raw.trim();
  const nfkc = trimmed.normalize('NFKC');
  const lower = nfkc.toLowerCase();

  if (lower.length === 0 || lower.length > PORTAL_EMAIL_MAX_LENGTH) {
    throw new PortalError(
      `Email length must be between 1 and ${PORTAL_EMAIL_MAX_LENGTH}`,
      'INVALID_EMAIL',
      400
    );
  }

  // ASCII-only verification according to §2-5
  if (!/^[\x21-\x7e]+@[\x21-\x7e]+$/.test(lower)) {
    throw new PortalError(
      'Email must only contain ASCII printable characters',
      'INVALID_EMAIL',
      400
    );
  }

  const atIndex = lower.indexOf('@');
  if (atIndex === -1 || atIndex !== lower.lastIndexOf('@')) {
    throw new PortalError('Email must contain exactly one @ symbol', 'INVALID_EMAIL', 400);
  }

  const local = lower.slice(0, atIndex);
  const domain = lower.slice(atIndex + 1);

  if (!local || !domain || !domain.includes('.') || domain.startsWith('.') || domain.endsWith('.')) {
    throw new PortalError('Invalid email domain format', 'INVALID_EMAIL', 400);
  }

  return lower;
}

export function isValidPortalEmail(raw: unknown): boolean {
  try {
    normalizePortalEmail(raw);
    return true;
  } catch {
    return false;
  }
}

export function hashPortalEmail(normalizedEmail: string): string {
  return crypto.createHash('sha256').update(normalizedEmail).digest('hex');
}
