import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useAuth } from '@/contexts/AuthContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useEquipments } from './useEquipments';

vi.mock('react', () => ({
  useState: vi.fn((init) => [init, vi.fn()]),
  useEffect: vi.fn((effect: () => void | (() => void)) => {
    effect();
  }),
  useRef: vi.fn((init) => ({ current: init })),
  useMemo: vi.fn((fn: () => unknown) => fn()),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('@/hooks/v2/useV2List', () => ({
  useV2List: vi.fn(),
}));

vi.mock('@/hooks/v2/useV2Realtime', () => ({
  useV2Realtime: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: vi.fn(() => ({ t: (k: string) => k })),
}));

describe('useEquipments v2 scope and resource mapping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('useEquipments calls useV2List for equipment and toolings, and useV2Realtime', () => {
    (useAuth as any).mockReturnValue({
      appUser: { company_code: 'COMP_DEMO' },
    });

    (useV2List as any).mockImplementation((resource: string) => {
      if (resource === 'equipment') {
        return {
          data: [{ id: 'eq-1', code: 'EQ001', name: 'CNC-1', equipment_type: 'CNC', status: 'ACTIVE' }],
          loading: false,
          refetch: vi.fn(),
        };
      }
      return {
        data: [{ id: 'tl-1', code: 'EQ001', name: 'MOLD-1', life_shots: '100000', current_shots: '500', status: 'ACTIVE' }],
        loading: false,
        refetch: vi.fn(),
      };
    });

    const res = useEquipments();

    expect(useV2List).toHaveBeenCalledWith('equipment');
    expect(useV2List).toHaveBeenCalledWith('toolings');
    expect(useV2Realtime).toHaveBeenCalledWith('COMP_DEMO', ['equipment', 'tooling'], expect.any(Function));
    expect(res.equipments).toHaveLength(1);
    expect(res.equipments[0].current_shots).toBe(500);
    expect(res.equipments[0].max_shots).toBe(100000);
  });
});
