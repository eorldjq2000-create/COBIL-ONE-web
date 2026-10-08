import { describe, it, expect } from 'vitest';
import {
  getErrorMessageByCode,
  sortLocations,
  previewNormalizedCode
} from './locationManager.logic';

describe('locationManager.logic', () => {
  const mockT = (key: string) => `[TR:${key}]`;

  describe('getErrorMessageByCode', () => {
    it('maps all error codes accurately', () => {
      expect(getErrorMessageByCode('CODE_TAKEN', mockT)).toBe('[TR:이미 쓰는 위치 코드입니다]');
      expect(getErrorMessageByCode('WAREHOUSE_NOT_FOUND', mockT)).toBe('[TR:창고를 찾을 수 없습니다]');
      expect(getErrorMessageByCode('BRANCH_FORBIDDEN', mockT)).toBe('[TR:해당 지점 창고에 접근할 권한이 없습니다]');
      expect(getErrorMessageByCode('LOCATION_NOT_FOUND', mockT)).toBe('[TR:위치를 찾을 수 없습니다]');
      expect(getErrorMessageByCode('INVALID_CODE', mockT)).toBe('[TR:유효하지 않은 위치 코드 형식입니다]');
      expect(getErrorMessageByCode('PERMISSION_DENIED', mockT)).toBe('[TR:권한이 없습니다]');
      expect(getErrorMessageByCode('INVALID_REQUEST', mockT)).toBe('[TR:입력값이 올바르지 않습니다]');
      expect(getErrorMessageByCode('UNKNOWN_ERROR', mockT)).toBe('[TR:오류가 발생했습니다]');
      expect(getErrorMessageByCode('', mockT)).toBe('[TR:오류가 발생했습니다]');
    });
  });

  describe('sortLocations', () => {
    const locs = [
      { id: '1', code_norm: 'C-01', is_active: true },
      { id: '2', code_norm: 'A-01', is_active: false },
      { id: '3', code_norm: 'B-01', is_active: true },
    ];

    it('sorts by code_norm ascending by default', () => {
      const sorted = sortLocations(locs, 'code');
      expect(sorted.map(l => l.code_norm)).toEqual(['A-01', 'B-01', 'C-01']);
    });

    it('sorts active locations first when sortBy is status', () => {
      const sorted = sortLocations(locs, 'status');
      expect(sorted.map(l => l.id)).toEqual(['3', '1', '2']);
    });
  });

  describe('previewNormalizedCode', () => {
    it('normalizes valid code and trims spaces', () => {
      const res = previewNormalizedCode('  zone-1 a 2  ');
      expect(res.isValid).toBe(true);
      expect(res.normalized).toBe('ZONE-1A2');
    });

    it('returns EMPTY error for whitespace only', () => {
      const res = previewNormalizedCode('   ');
      expect(res.isValid).toBe(false);
      expect(res.error).toBe('EMPTY');
    });

    it('returns TOO_LONG error when exceeding 30 characters', () => {
      const res = previewNormalizedCode('A'.repeat(31));
      expect(res.isValid).toBe(false);
      expect(res.error).toBe('TOO_LONG');
    });

    it('returns INVALID_CHARS for unsupported symbols or Korean', () => {
      const res = previewNormalizedCode('위치-01');
      expect(res.isValid).toBe(false);
      expect(res.error).toBe('INVALID_CHARS');
    });
  });
});
