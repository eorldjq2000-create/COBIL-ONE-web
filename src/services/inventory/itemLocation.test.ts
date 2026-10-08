import { describe, expect, it, vi } from 'vitest';
import {
  ItemLocationError,
  readLocationForItem,
  applyLocation,
  detachOnTextEdit,
  matchLocationByCode,
} from './itemLocation';

describe('itemLocation service', () => {
  const mockDbHelper = (docData: Record<string, unknown> | null, branchSwitch = false) => ({
    collection: vi.fn((col: string) => ({
      doc: vi.fn(() => ({
        get: vi.fn(async () => ({ exists: true, data: () => ({ branch_isolation: branchSwitch }) })),
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({ exists: docData !== null, data: () => docData, id: 'loc-1' })),
          })),
        })),
      })),
    })),
  });

  describe('readLocationForItem', () => {
    it('위치 문서가 없으면 LOCATION_NOT_FOUND (400) 에러를 던진다', async () => {
      const db = mockDbHelper(null);
      await expect(
        readLocationForItem(null, db, 'COMP_1', 'wh-1', 'loc-1')
      ).rejects.toMatchObject({ code: 'LOCATION_NOT_FOUND', status: 400 });
    });

    it('창고 불일치 시 LOCATION_OTHER_WAREHOUSE (400) 에러를 던진다', async () => {
      const db = mockDbHelper({ warehouse_id: 'wh-2', is_active: true, code: 'A-01' });
      await expect(
        readLocationForItem(null, db, 'COMP_1', 'wh-1', 'loc-1')
      ).rejects.toMatchObject({ code: 'LOCATION_OTHER_WAREHOUSE', status: 400 });
    });

    it('비활성 위치 시 LOCATION_INACTIVE (400) 에러를 던진다', async () => {
      const db = mockDbHelper({ warehouse_id: 'wh-1', is_active: false, code: 'A-01' });
      await expect(
        readLocationForItem(null, db, 'COMP_1', 'wh-1', 'loc-1')
      ).rejects.toMatchObject({ code: 'LOCATION_INACTIVE', status: 400 });
    });

    it('같은 창고의 사용 중 위치는 { id, code } 를 반환한다', async () => {
      const db = mockDbHelper({ warehouse_id: 'wh-1', is_active: true, code: 'A-01' });
      const result = await readLocationForItem(null, db, 'COMP_1', 'wh-1', 'loc-1');
      expect(result).toEqual({ id: 'loc-1', code: 'A-01' });
    });

    it('tx 가 제공되면 tx.get 을 호출하여 위치를 조회한다', async () => {
      const db = mockDbHelper(null);
      const mockTx = {
        get: vi.fn(async () => ({
          exists: true,
          id: 'loc-tx-1',
          data: () => ({ warehouse_id: 'wh-1', is_active: true, code: 'B-02' }),
        })),
      };
      const result = await readLocationForItem(mockTx as any, db, 'COMP_1', 'wh-1', 'loc-tx-1');
      expect(result).toEqual({ id: 'loc-tx-1', code: 'B-02' });
      expect(mockTx.get).toHaveBeenCalledTimes(1);
    });

    it('지점 격리 켜짐 상태에서 타 지점 창고 위치 접근 시 BRANCH_FORBIDDEN (403) 에러를 던진다', async () => {
      const db = mockDbHelper({ warehouse_id: 'wh-1', is_active: true, code: 'A-01', branch_uid: 'B2' }, true);
      const actor = { uid: 'u1', role: 'MEMBER' as const, branch_uid: 'B1' };
      await expect(
        readLocationForItem(null, db, 'COMP_1', 'wh-1', 'loc-1', actor)
      ).rejects.toMatchObject({ code: 'BRANCH_FORBIDDEN', status: 403 });
    });
  });

  describe('applyLocation', () => {
    it('location_id 와 location 문자열(코드)을 함께 쓴다', () => {
      const payload: Record<string, unknown> = {};
      applyLocation(payload, { id: 'loc-100', code: 'Z-99' });
      expect(payload).toEqual({ location_id: 'loc-100', location: 'Z-99' });
    });
  });

  describe('detachOnTextEdit', () => {
    it('location 문자열만 오고 location_id 가 없으면 location_id 를 null 로 설정한다', () => {
      const payload: Record<string, unknown> = { location: '직접입력위치' };
      detachOnTextEdit(payload);
      expect(payload.location_id).toBeNull();
      expect(payload.location).toBe('직접입력위치');
    });

    it('location_id 가 함께 있으면 null 로 덮어쓰지 않는다', () => {
      const payload: Record<string, unknown> = { location: 'A-01', location_id: 'loc-1' };
      detachOnTextEdit(payload);
      expect(payload.location_id).toBe('loc-1');
    });

    it('location 필드가 없으면 location_id 를 추가하지 않는다', () => {
      const payload: Record<string, unknown> = { item_name: '자재명' };
      detachOnTextEdit(payload);
      expect('location_id' in payload).toBe(false);
    });
  });

  describe('matchLocationByCode', () => {
    const locations = [
      { id: '1', code: 'A-01', code_norm: 'A-01', is_active: true, warehouse_id: 'wh-1' },
      { id: '2', code: 'B-01', code_norm: 'B-01', is_active: false, warehouse_id: 'wh-1' },
      { id: '3', code: 'C-01', code_norm: 'C-01', is_active: true, warehouse_id: 'wh-2' },
      { id: '4', code: 'D-01', code_norm: 'D-01', is_active: true, warehouse_id: 'wh-1' },
    ];

    it("' a-01 ' 공백 포함 소문자를 A-01 에 일치시킨다", () => {
      const match = matchLocationByCode(locations, ' a-01 ');
      expect(match).toEqual(locations[0]);
    });

    it('비활성 위치는 제외한다', () => {
      const match = matchLocationByCode(locations, 'b-01');
      expect(match).toBeNull();
    });

    it('다른 창고 위치는 제외한다', () => {
      const match = matchLocationByCode(locations, 'c-01', 'wh-1');
      expect(match).toBeNull();
    });

    it('일치하는 위치가 없으면 null 을 반환한다', () => {
      const match = matchLocationByCode(locations, 'NON-EXISTENT');
      expect(match).toBeNull();
    });

    it('유효하지 않은 코드 형식이면 null 을 반환한다', () => {
      expect(matchLocationByCode(locations, '   ')).toBeNull();
      expect(matchLocationByCode(locations, null)).toBeNull();
    });
  });
});
