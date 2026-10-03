import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { GET } from './route';

describe('GET /api/public/site-config', () => {
  let mockGet: ReturnType<typeof vi.fn>;
  let mockDoc: ReturnType<typeof vi.fn>;
  let mockCollection: ReturnType<typeof vi.fn>;
  let mockDb: { collection: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGet = vi.fn();
    mockDoc = vi.fn().mockReturnValue({ get: mockGet });
    mockCollection = vi.fn().mockReturnValue({ doc: mockDoc });
    mockDb = { collection: mockCollection };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  it('1. 문서 존재(priceCore 12000, discountCore 10) -> 200, {corePrice:10800}, CORS 헤더, Cache-Control, 키 1개만 존재', async () => {
    mockGet.mockResolvedValue({
      exists: true,
      data: () => ({
        priceCore: 12000,
        discountCore: 10,
      }),
    });

    const res = await GET();
    expect(res.status).toBe(200);

    const headers = res.headers;
    expect(headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(headers.get('Cache-Control')).toContain('s-maxage=60');

    const body = await res.json();
    expect(body).toEqual({
      corePrice: 10800,
      modules: expect.any(Array),
      fromPrice: expect.any(Number),
    });
    expect(Object.keys(body)).toHaveLength(3);
    expect(Object.keys(body)[0]).toBe('corePrice');
  });

  it('2. 문서 없음 -> 200, {corePrice:10000}', async () => {
    mockGet.mockResolvedValue({
      exists: false,
      data: () => null,
    });

    const res = await GET();
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body).toMatchObject({ corePrice: 10000, fromPrice: 10000 });
    expect(Array.isArray(body.modules)).toBe(true);
  });

  it('3. get() throw 시 -> 200, {corePrice:10000}, Cache-Control no-store', async () => {
    mockGet.mockRejectedValue(new Error('Firestore connection failed'));

    const res = await GET();
    expect(res.status).toBe(200);

    const headers = res.headers;
    expect(headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(headers.get('Cache-Control')).toBe('no-store');

    const body = await res.json();
    expect(body).toMatchObject({ corePrice: 10000, fromPrice: 10000 });
    expect(Array.isArray(body.modules)).toBe(true);
  });
});
