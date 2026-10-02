import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createMockExcelFile } from './route.test-utils';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_SERVER_TIMESTAMP' },
  Timestamp: { now: () => 'MOCK_TIMESTAMP' },
}));

import { POST } from './route';

describe('POST /api/inventory/excel-import - Preview Mode', () => {
  let mockDb: any;
  let mockBatch: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockBatch = {
      set: vi.fn(),
      update: vi.fn(),
      commit: vi.fn().mockResolvedValue(undefined),
    };
    mockDb = {
      batch: vi.fn().mockReturnValue(mockBatch),
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({
              collection: vi.fn(() => ({
                get: vi.fn().mockResolvedValue({
                  docs: [
                    {
                      id: 'existing-1',
                      data: () => ({
                        item_name: '기존자재',
                        sku_code: 'SKU-001',
                        quantity: 10,
                        safety_stock: 5,
                      }),
                    },
                  ],
                }),
              })),
            })),
          })),
        })),
      })),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP_1', role: 'admin' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('preview 모드: 쓰기 0건(batch 미호출), 행 번호, 오류 및 신규/수정 상태를 올바르게 반환한다', async () => {
    const excelRows = [
      {
        자재명: '기존자재',
        '바코드(SKU)': 'SKU-001',
        수량: 5,
      },
      {
        자재명: '신규부품',
        '바코드(SKU)': 'SKU-NEW',
        수량: 10,
      },
      {
        자재명: '',
        '바코드(SKU)': 'SKU-ERR1',
        수량: 3,
      },
      {
        자재명: '불량수량부품',
        '바코드(SKU)': 'SKU-ERR2',
        수량: 'abc',
      },
    ];

    const file = await createMockExcelFile(excelRows);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('listId', 'list-1');
    formData.append('folderId', 'folder-1');
    formData.append('mode', 'preview');

    const req = new NextRequest('http://localhost/api/inventory/excel-import', {
      method: 'POST',
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    // 쓰기 0 검증
    expect(mockDb.batch).not.toHaveBeenCalled();
    expect(mockBatch.set).not.toHaveBeenCalled();
    expect(mockBatch.update).not.toHaveBeenCalled();
    expect(mockBatch.commit).not.toHaveBeenCalled();

    const data = await res.json();
    expect(data.mode).toBe('preview');
    expect(data.headers).toContain('자재명');
    expect(data.summary.total).toBe(4);
    expect(data.summary.valid).toBe(2);
    expect(data.summary.invalid).toBe(2);
    expect(data.summary.update).toBe(1);
    expect(data.summary.new).toBe(1);

    // 행 번호 검증 (헤더가 1행이므로 데이터는 2행부터)
    expect(data.rows[0].row).toBe(2);
    expect(data.rows[0].item_name).toBe('기존자재');
    expect(data.rows[0].action).toBe('update');
    expect(data.rows[0].errors).toHaveLength(0);

    expect(data.rows[1].row).toBe(3);
    expect(data.rows[1].item_name).toBe('신규부품');
    expect(data.rows[1].action).toBe('new');
    expect(data.rows[1].errors).toHaveLength(0);

    // 오류 검증
    expect(data.rows[2].row).toBe(4);
    expect(data.rows[2].errors).toContain('품목명 없음');

    expect(data.rows[3].row).toBe(5);
    expect(data.rows[3].errors).toContain('숫자 아님: 수량');
  });
});
