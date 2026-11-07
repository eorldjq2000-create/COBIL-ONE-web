import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import MrpCreateProductionOrderButton from '../../mrp/components/MrpCreateProductionOrderButton';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/apiClient', () => ({ useApiClient: () => apiFetch }));
vi.mock('@/lib/firebase', () => ({ db: {} }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({
  appUser: { company_code: 'COMP-A', branch: 'HQ' },
}) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock('@/utils/permissions', () => ({ hasPermission: () => true }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(), collection: vi.fn(), query: vi.fn(), where: vi.fn(), limit: vi.fn(), getDocs: vi.fn(),
  getDoc: vi.fn(async () => ({ exists: () => true, id: 'bom-1',
    data: () => ({ product_name: '테스트 제품', materials: [] }),
  })),
}));

describe('MRP production-order response errors', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('JSON 파싱 실패 응답은 오류 토스트를 표시하고 성공 처리하지 않는다', async () => {
    apiFetch.mockResolvedValue(new Response('<html>gateway error</html>', { status: 502 }));
    render(<MrpCreateProductionOrderButton bomId="bom-1" quantity={10} dueDate="2026-12-31" runId="run-1" />);
    const button = screen.getByRole('button', { name: 'mrp.createProductionOrder' }) as HTMLButtonElement;
    fireEvent.click(button);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('서버 응답을 해석할 수 없습니다. 다시 시도하세요.'));
    expect(toast.success).not.toHaveBeenCalled();
    expect(button.disabled).toBe(false);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    const [path, init] = apiFetch.mock.calls[0];
    expect(path).toBe('/api/trade/production-orders');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toMatchObject({ product_id: 'bom-1', quantity: 10, due_date: '2026-12-31' });
  });
});
