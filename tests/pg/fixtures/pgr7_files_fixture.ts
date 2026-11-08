import crypto from 'node:crypto';
import * as jose from 'jose';
import type { SeedData } from './seed';

export interface TestAuthTokens {
  tokenA: string;
  tokenB: string;
  tokenNoPerm: string;
}

export async function createTestTokens(
  privateKey: jose.KeyLike,
  userAId: string,
  userBId: string,
  userNoPermId: string
): Promise<TestAuthTokens> {
  const signToken = (sub: string) =>
    new jose.SignJWT({ email: `${sub}@example.com`, aal: 'aal2' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(sub)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

  const [tokenA, tokenB, tokenNoPerm] = await Promise.all([
    signToken(userAId),
    signToken(userBId),
    signToken(userNoPermId),
  ]);

  return { tokenA, tokenB, tokenNoPerm };
}

export function makePostReq(
  url: string,
  token: string,
  companyId: string,
  body: unknown,
  idemKey = `idem-file-${crypto.randomUUID()}`
): Request {
  return new Request(url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'x-company-id': companyId,
      'idempotency-key': idemKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

export function makeGetReq(
  url: string,
  token: string,
  companyId: string
): Request {
  return new Request(url, {
    method: 'GET',
    headers: {
      authorization: `Bearer ${token}`,
      'x-company-id': companyId,
    },
  });
}

export function makePutBinaryReq(
  url: string,
  data: Uint8Array | Buffer,
  mime = 'application/pdf'
): Request {
  return new Request(url, {
    method: 'PUT',
    headers: {
      'content-type': mime,
    },
    body: new Uint8Array(data),
  });
}

export function createDummyPdf(content = 'Test PDF payload'): {
  bytes: Buffer;
  sha256Hex: string;
  size: number;
} {
  // PDF 헤더 %PDF-1.4 를 붙여 유효한 PDF 매직 넘버 보장
  const header = Buffer.from('%PDF-1.4\n');
  const body = Buffer.from(content);
  const bytes = Buffer.concat([header, body]);
  const sha256Hex = crypto.createHash('sha256').update(bytes).digest('hex');
  return { bytes, sha256Hex, size: bytes.length };
}

export function fileIntentInput(
  seed: SeedData,
  dummy = createDummyPdf(),
  overrides: Record<string, unknown> = {}
) {
  return {
    original_name: 'contract.pdf',
    mime_type: 'application/pdf',
    size_bytes: dummy.size,
    sha256: dummy.sha256Hex,
    owner_type: 'hr_contract',
    owner_id: seed.userAId,
    purpose: 'employment_contract',
    ...overrides,
  };
}
