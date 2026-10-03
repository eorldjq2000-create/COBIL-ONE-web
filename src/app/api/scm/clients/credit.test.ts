import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const mockSet = vi.fn();
  const mockUpdate = vi.fn();
  const mockSubDoc = vi.fn(() => ({
    id: 'mock-client-id',
    set: mockSet,
    update: mockUpdate,
  }));
  const mockSubCollection = vi.fn(() => ({
    doc: mockSubDoc,
  }));
  const mockDoc = vi.fn(() => ({
    id: 'doc-id',
    collection: mockSubCollection,
  }));
  const mockCollection = vi.fn(() => ({
    doc: mockDoc,
  }));

  return {
    verifyUser: vi.fn(),
    mockSet,
    mockUpdate,
    mockSubDoc,
    mockSubCollection,
    mockDoc,
    mockCollection,
    adminDb: {
      collection: mockCollection,
    },
  };
});

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: mocks.adminDb,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  adminApp: {},
}));

import { POST } from './route';
import { PUT } from './[id]/route';

describe('Clients credit_limit API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_1',
      userData: { company_code: 'TEST_CO', uid: 'user_1', role: 'admin' },
    });
  });

  describe('POST /api/scm/clients', () => {
    it('saves valid credit_limit (integer >= 0)', async () => {
      const req = new NextRequest('http://localhost:3000/api/scm/clients', {
        method: 'POST',
        body: JSON.stringify({
          client_name: '테스트거래처',
          credit_limit: 10000000,
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(201);
      expect(mocks.mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          client_name: '테스트거래처',
          credit_limit: 10000000,
        })
      );
    });

    it('defaults credit_limit to 0 when omitted', async () => {
      const req = new NextRequest('http://localhost:3000/api/scm/clients', {
        method: 'POST',
        body: JSON.stringify({
          client_name: '기본한도거래처',
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(201);
      expect(mocks.mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          client_name: '기본한도거래처',
          credit_limit: 0,
        })
      );
    });

    it('rejects negative credit_limit with 400', async () => {
      const req = new NextRequest('http://localhost:3000/api/scm/clients', {
        method: 'POST',
        body: JSON.stringify({
          client_name: '음수한도',
          credit_limit: -500,
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe('Invalid credit_limit');
    });

    it('rejects float credit_limit with 400', async () => {
      const req = new NextRequest('http://localhost:3000/api/scm/clients', {
        method: 'POST',
        body: JSON.stringify({
          client_name: '소수한도',
          credit_limit: 123.45,
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe('Invalid credit_limit');
    });

    it('rejects string credit_limit with 400', async () => {
      const req = new NextRequest('http://localhost:3000/api/scm/clients', {
        method: 'POST',
        body: JSON.stringify({
          client_name: '문자한도',
          credit_limit: '10000',
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe('Invalid credit_limit');
    });
  });

  describe('PUT /api/scm/clients/[id]', () => {
    it('updates credit_limit when valid', async () => {
      const req = new NextRequest('http://localhost:3000/api/scm/clients/c_1', {
        method: 'PUT',
        body: JSON.stringify({
          client_name: '수정거래처',
          credit_limit: 20000000,
        }),
      });

      const res = await PUT(req, { params: Promise.resolve({ id: 'c_1' }) });
      expect(res.status).toBe(200);
      expect(mocks.mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          client_name: '수정거래처',
          credit_limit: 20000000,
        })
      );
    });

    it('rejects invalid credit_limit on PUT with 400', async () => {
      const req = new NextRequest('http://localhost:3000/api/scm/clients/c_1', {
        method: 'PUT',
        body: JSON.stringify({
          client_name: '수정거래처',
          credit_limit: -1,
        }),
      });

      const res = await PUT(req, { params: Promise.resolve({ id: 'c_1' }) });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe('Invalid credit_limit');
    });
  });
});
