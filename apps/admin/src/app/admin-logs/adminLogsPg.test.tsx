// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminLogsPage from './page';

const firestoreMocks = {
  collection: vi.fn(),
  getDocs: vi.fn(),
  query: vi.fn(),
  onSnapshot: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
};

vi.mock('firebase/firestore', () => firestoreMocks);
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const mockAuthValue = {
  appUser: { email: 'eorldjq2000@gmail.com', uid: 'test-admin-uid' },
  currentUser: { getIdToken: vi.fn(async () => 'mock-jwt-token') },
};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockAuthValue,
}));

describe('AdminLogsPage (Postgres API integration)', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    vi.clearAllMocks();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    vi.stubGlobal('fetch', vi.fn(async (input: any) => {
      const urlStr = typeof input === 'string' ? input : input?.url || '';
      if (urlStr.includes('/api/admin/audit-log')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            rows: [
              {
                id: 'row-1',
                operator_name: '관리자A',
                action: 'ACTION_ONE',
                target_type: 'user',
                target_id: 'u1',
                details: '첫번째 작업',
                created_at: '2026-11-10T01:00:00.000Z',
              },
              {
                id: 'row-2',
                operator_name: '관리자B',
                action: 'ACTION_TWO',
                target_type: 'company',
                target_id: 'c1',
                details: '두번째 작업',
                created_at: '2026-11-10T02:00:00.000Z',
              },
              {
                id: 'row-3',
                operator_name: '관리자C',
                action: 'ACTION_THREE',
                target_type: 'role',
                target_id: 'r1',
                details: '세번째 작업',
                created_at: '2026-11-10T03:00:00.000Z',
              },
            ],
            next: null,
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }));
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    vi.unstubAllGlobals();
  });

  it('renders 3 rows from GET /api/admin/audit-log without calling firestore', async () => {
    await act(async () => {
      root.render(<AdminLogsPage />);
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(firestoreMocks.collection).toHaveBeenCalledTimes(0);
    expect(firestoreMocks.getDocs).toHaveBeenCalledTimes(0);
    expect(firestoreMocks.onSnapshot).toHaveBeenCalledTimes(0);
    expect(firestoreMocks.query).toHaveBeenCalledTimes(0);

    const tableRows = host.querySelectorAll('tbody tr');
    expect(tableRows.length).toBe(3);
    expect(host.textContent).toContain('ACTION_ONE');
    expect(host.textContent).toContain('ACTION_TWO');
    expect(host.textContent).toContain('ACTION_THREE');
    expect(host.textContent).toContain('관리자A');
    expect(host.textContent).toContain('관리자B');
    expect(host.textContent).toContain('관리자C');
  });
});
