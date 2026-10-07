import { describe, it, expect, vi } from 'vitest';
import { readBranchSwitch, scopeAdminQuery, filterByScope } from './serverScope';

describe('serverScope - 서버 사이드 지점 스코프 헬퍼', () => {
  describe('readBranchSwitch', () => {
    it('문서 없음, "true", 1 등 비-불리언 값은 false, 엄격한 true 만 true 반환', async () => {
      const createDbWithData = (data: any, exists = true): any => ({
        collection: (col: string) => ({
          doc: (docId: string) => ({
            get: vi.fn(async () => ({
              exists,
              data: () => data,
            })),
          }),
        }),
      });

      // 문서 없음 -> false
      const dbNotExists = createDbWithData(null, false);
      expect(await readBranchSwitch(dbNotExists, 'COMP_1')).toBe(false);

      // 문자열 "true" -> false
      const dbStringTrue = createDbWithData({ branch_isolation: 'true' });
      expect(await readBranchSwitch(dbStringTrue, 'COMP_1')).toBe(false);

      // 숫자 1 -> false
      const dbNumOne = createDbWithData({ branch_isolation: 1 });
      expect(await readBranchSwitch(dbNumOne, 'COMP_1')).toBe(false);

      // boolean false -> false
      const dbBoolFalse = createDbWithData({ branch_isolation: false });
      expect(await readBranchSwitch(dbBoolFalse, 'COMP_1')).toBe(false);

      // boolean true -> true
      const dbBoolTrue = createDbWithData({ branch_isolation: true });
      expect(await readBranchSwitch(dbBoolTrue, 'COMP_1')).toBe(true);

      // 회사 코드 빈값 -> false
      expect(await readBranchSwitch(dbBoolTrue, '')).toBe(false);
    });
  });

  describe('scopeAdminQuery', () => {
    it('scope "ALL": where 호출 0회 (q 그대로 반환)', () => {
      const mockQuery: any = { where: vi.fn() };
      const result = scopeAdminQuery(mockQuery, 'ALL');
      expect(result).toBe(mockQuery);
      expect(mockQuery.where).not.toHaveBeenCalled();
    });

    it('scope ["B1"]: where("branch_uid", "in", ["B1"]) 호출', () => {
      const mockQuery: any = { where: vi.fn().mockReturnThis() };
      const result = scopeAdminQuery(mockQuery, ['B1']);
      expect(mockQuery.where).toHaveBeenCalledWith('branch_uid', 'in', ['B1']);
      expect(result).toBe(mockQuery);
    });

    it('scope 배열 30개 초과(31개): throw 에러', () => {
      const mockQuery: any = { where: vi.fn() };
      const longScope = Array.from({ length: 31 }, (_, i) => `B_${i}`);
      expect(() => scopeAdminQuery(mockQuery, longScope)).toThrow(/limit/);
      expect(mockQuery.where).not.toHaveBeenCalled();
    });
  });

  describe('filterByScope', () => {
    const docs = [
      { id: '1', branch_uid: 'B1' },
      { id: '2', branch_uid: 'B2' },
      { id: '3', branch_uid: ' 공통 ' },
      { id: '4', branch_uid: null },
      { id: '5' },
    ];

    it('scope "ALL": 모든 문서 반환', () => {
      const filtered = filterByScope(docs, 'ALL');
      expect(filtered).toHaveLength(5);
    });

    it('scope ["B1", "공통"]: 일치하는 문서만 필터링 (공백 정규화 포함)', () => {
      const filtered = filterByScope(docs, ['B1', '공통']);
      expect(filtered).toEqual([
        { id: '1', branch_uid: 'B1' },
        { id: '3', branch_uid: ' 공통 ' },
      ]);
    });

    it('scope ["B3"]: 일치 문서 없으면 빈 배열', () => {
      const filtered = filterByScope(docs, ['B3']);
      expect(filtered).toEqual([]);
    });
  });
});
