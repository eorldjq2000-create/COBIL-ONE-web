import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  send: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@aws-sdk/client-s3', () => {
  return {
    S3Client: class {
      send = mocks.send;
    },
    GetObjectCommand: class {},
  };
});

import { GET } from './route';

describe('GET /api/finance/journal/receipt-proxy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects requests with missing parameters with 400', async () => {
    const req = new NextRequest('http://localhost/api/finance/journal/receipt-proxy');
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it('rejects invalid or unauthorized tokens with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });

    const req = new NextRequest('http://localhost/api/finance/journal/receipt-proxy?key=COMP_A/receipt.jpg&token=bad');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('rejects cross-company access with 403 when key does not start with user company_code', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_1',
      userData: { company_code: 'COMPANY_A', role: 'staff' },
      status: 200,
    });

    const req = new NextRequest('http://localhost/api/finance/journal/receipt-proxy?key=COMPANY_B/receipts/2026/08/1.jpg&token=valid');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('allows access when key matches user company_code', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_1',
      userData: { company_code: 'COMPANY_A', role: 'staff' },
      status: 200,
    });

    mocks.send.mockResolvedValue({
      ContentType: 'image/jpeg',
      Body: {
        transformToWebStream: () => new ReadableStream(),
      },
    });

    const req = new NextRequest('http://localhost/api/finance/journal/receipt-proxy?key=COMPANY_A/receipts/2026/08/1.jpg&token=valid');
    const res = await GET(req);
    expect(res.status).toBe(200);
  });
});
