import crypto from 'crypto';

export interface ResumeTokenPayload {
  company_code: string;
  jobId: string;
  candidateId: string;
  resumeUrl: string;
  photoUrl?: string;
  exp: number;
}

export function getApplySecret(): string | null {
  const secret =
    process.env.APPLY_HMAC_SECRET ||
    process.env.MFA_ENCRYPTION_SECRET ||
    process.env.PORTONE_API_SECRET ||
    process.env.FIREBASE_PRIVATE_KEY ||
    null;
  if (!secret || typeof secret !== 'string' || secret.trim().length === 0) {
    return null;
  }
  return crypto.createHash('sha256').update('apply-token:' + secret.trim()).digest('hex');
}

export function signResumeToken(payload: ResumeTokenPayload, secret: string): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${signature}`;
}

export function verifyResumeToken(
  token: unknown,
  secret: string,
  expected: { company_code: string; jobId: string; candidateId: string; resumeUrl: string; photoUrl?: string }
): { ok: boolean; reason?: string } {
  if (typeof token !== 'string' || !token) {
    return { ok: false, reason: 'TOKEN_MISSING' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { ok: false, reason: 'TOKEN_MALFORMED' };
  }
  const [data, signature] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, reason: 'TOKEN_INVALID_SIGNATURE' };
  }

  let parsed: ResumeTokenPayload;
  try {
    parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'TOKEN_PAYLOAD_CORRUPT' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, reason: 'TOKEN_PAYLOAD_INVALID' };
  }

  if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
    return { ok: false, reason: 'TOKEN_EXPIRED' };
  }

  if (
    parsed.company_code !== expected.company_code ||
    parsed.jobId !== expected.jobId ||
    parsed.candidateId !== expected.candidateId ||
    parsed.resumeUrl !== expected.resumeUrl
  ) {
    return { ok: false, reason: 'TOKEN_MISMATCH' };
  }

  const expectedPhoto = expected.photoUrl?.trim() || undefined;
  const parsedPhoto = parsed.photoUrl?.trim() || undefined;
  if (expectedPhoto !== parsedPhoto) {
    return { ok: false, reason: 'TOKEN_PHOTO_MISMATCH' };
  }

  return { ok: true };
}
