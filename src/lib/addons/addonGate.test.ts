import { describe, it, expect } from 'vitest';
import { requireAddon, toAddonResponse } from './addonGate';

describe('requireAddon (ADDON-1 §2)', () => {
  it('회사 데이터가 없으면 403 ADDON_REQUIRED 반환', async () => {
    const res = await requireAddon(null, 'addon_hometax');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(403);
      expect(res.code).toBe('ADDON_REQUIRED');
    }
  });

  it('옵션이 미구독 상태이면 403 ADDON_REQUIRED 반환', async () => {
    const company = {
      activeModules: {
        core: { status: 'ACTIVE' },
        finance: { status: 'ACTIVE' },
      },
    };
    const res = await requireAddon(company, 'addon_hometax');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(403);
      expect(res.code).toBe('ADDON_REQUIRED');
    }
  });

  it('옵션이 EXPIRED 상태이면 403 ADDON_REQUIRED 반환', async () => {
    const company = {
      activeModules: {
        addon_hometax: { status: 'EXPIRED' },
      },
    };
    const res = await requireAddon(company, 'addon_hometax');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(403);
      expect(res.code).toBe('ADDON_REQUIRED');
    }
  });

  it('옵션이 ACTIVE 상태이면 성공 및 qty 반환', async () => {
    const company = {
      activeModules: {
        addon_hometax: { status: 'ACTIVE', qty: 1 },
      },
    };
    const res = await requireAddon(company, 'addon_hometax');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.qty).toBe(1);
    }
  });

  it('은행 계좌 수 한도 초과 시 403 ADDON_QTY_EXCEEDED 반환', async () => {
    const company = {
      activeModules: {
        addon_bank: { status: 'ACTIVE', qty: 2 },
      },
    };
    // 3개 계좌 수집 요청 시도 -> 허용량 2 초과
    const res = await requireAddon(company, 'addon_bank', { qty: 3 });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(403);
      expect(res.code).toBe('ADDON_QTY_EXCEEDED');
      expect(res.allowedQty).toBe(2);
      expect(res.requestedQty).toBe(3);
    }

    // 2개 계좌 수집 요청 시도 -> 성공
    const okRes = await requireAddon(company, 'addon_bank', { qty: 2 });
    expect(okRes.ok).toBe(true);
  });

  it('db mock을 통한 회사 코드 조회 지원', async () => {
    const mockDb = {
      collection: () => ({
        doc: (id: string) => ({
          get: async () => ({
            exists: id === 'COMP_1',
            data: () => ({
              activeModules: {
                addon_bank: { status: 'ACTIVE', qty: 5 },
              },
            }),
          }),
        }),
      }),
    };

    const res = await requireAddon('COMP_1', 'addon_bank', { db: mockDb, qty: 3 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.qty).toBe(5);
    }

    const notFound = await requireAddon('COMP_999', 'addon_bank', { db: mockDb });
    expect(notFound.ok).toBe(false);
  });

  it('toAddonResponse 헬퍼 검증', () => {
    const okRes = { ok: true as const, qty: 1, activeModule: {} };
    expect(toAddonResponse(okRes)).toBeNull();

    const failRes = {
      ok: false as const,
      status: 403 as const,
      code: 'ADDON_REQUIRED' as const,
      message: '옵션 필요',
    };
    const response = toAddonResponse(failRes);
    expect(response).not.toBeNull();
    expect(response?.status).toBe(403);
  });
});
