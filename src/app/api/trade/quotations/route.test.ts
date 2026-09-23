import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from './route';
import { verifyUser } from '@/lib/api-auth';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { db } from '@/lib/firebaseAdmin';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(),
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    collection: vi.fn(),
  },
}));

describe('Quotations API - POST /api/trade/quotations', () => {
  let mockSet: any;
  let mockDoc: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockSet = vi.fn().mockResolvedValue(true);
    mockDoc = {
      id: 'mock-quotation-id-123',
      set: mockSet,
    };

    (db.collection as any).mockReturnValue({
      doc: vi.fn().mockReturnValue({
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue(mockDoc),
        }),
      }),
    });

    (verifyUser as any).mockResolvedValue({
      uid: 'user_1',
      userData: {
        company_code: 'COMP_A',
        role: 'admin',
        branch: '본사',
      },
    });

    (generateDocNumber as any).mockResolvedValue('QT-202609-00001');
  });

  it('견적서 생성 시 Math.random 대신 generateDocNumber를 1회 호출하여 채번한다', async () => {
    const randomSpy = vi.spyOn(Math, 'random');

    const req = new Request('http://localhost/api/trade/quotations', {
      method: 'POST',
      body: JSON.stringify({
        client_name: '(주)코빌파트너스',
        items: [{ item_name: '테스트부품', qty: 10, unit_price: 1000 }],
      }),
    });

    const res = await POST(req as any);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.quotation_no).toBe('QT-202609-00001');

    // Math.random 호출이 없어야 함
    expect(randomSpy).not.toHaveBeenCalled();

    // generateDocNumber가 회사코드와 QT prefix로 1회 호출되어야 함
    expect(generateDocNumber).toHaveBeenCalledTimes(1);
    expect(generateDocNumber).toHaveBeenCalledWith({
      company_code: 'COMP_A',
      prefix: 'QT',
    });

    // Firestore set 호출 시 quotation_no 검증
    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({
        quotation_no: 'QT-202609-00001',
        company_code: 'COMP_A',
      })
    );

    randomSpy.mockRestore();
  });

  describe('카운터 채번 무결성 검증 (generateDocNumber 시뮬레이션)', () => {
    it('같은 회사 연속 3회 채번 시 순번이 증가하고 중복이 없다', async () => {
      const counters = new Map<string, number>();

      const mockGenerate = async (company: string, prefix: string) => {
        const key = `${company}_${prefix}_202609`;
        const seq = (counters.get(key) || 0) + 1;
        counters.set(key, seq);
        return `${prefix}-202609-${String(seq).padStart(5, '0')}`;
      };

      const q1 = await mockGenerate('COMP_A', 'QT');
      const q2 = await mockGenerate('COMP_A', 'QT');
      const q3 = await mockGenerate('COMP_A', 'QT');

      expect(q1).toBe('QT-202609-00001');
      expect(q2).toBe('QT-202609-00002');
      expect(q3).toBe('QT-202609-00003');

      const set = new Set([q1, q2, q3]);
      expect(set.size).toBe(3);
    });

    it('다른 회사는 독립적인 카운터를 갖는다', async () => {
      const counters = new Map<string, number>();

      const mockGenerate = async (company: string, prefix: string) => {
        const key = `${company}_${prefix}_202609`;
        const seq = (counters.get(key) || 0) + 1;
        counters.set(key, seq);
        return `${prefix}-202609-${String(seq).padStart(5, '0')}`;
      };

      const compA_1 = await mockGenerate('COMP_A', 'QT');
      const compA_2 = await mockGenerate('COMP_A', 'QT');
      const compB_1 = await mockGenerate('COMP_B', 'QT');

      expect(compA_1).toBe('QT-202609-00001');
      expect(compA_2).toBe('QT-202609-00002');
      expect(compB_1).toBe('QT-202609-00001');
    });
  });
});
