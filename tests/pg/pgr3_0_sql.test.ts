import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import {
  quoteIdent,
  buildList,
  buildGet,
  buildInsert,
  buildUpdate,
  buildTransition,
  buildCancel,
} from '../../src/server/resources/sql';
import type { ResourceDef } from '../../src/server/resources/types';

describe('PGR3-0: SQL Generator', () => {
  const partyDef: ResourceDef = {
    name: 'parties',
    table: 'party',
    resourceType: 'party',
    createSchema: z.object({
      party_code: z.string(),
      legal_name: z.string(),
    }),
    updateSchema: z.object({
      legal_name: z.string().optional(),
    }),
    listColumns: ['party_code', 'legal_name'],
    filters: ['party_code', 'status'],
    cancellable: true,
  };

  describe('quoteIdent', () => {
    it('유효한 식별자를 큰따옴표로 감싸서 반환한다', () => {
      expect(quoteIdent('party')).toBe('"party"');
      expect(quoteIdent('party_code')).toBe('"party_code"');
    });

    it('주입 시도나 규격 외 문자가 포함되면 에러를 던진다', () => {
      expect(() => quoteIdent('parties;drop')).toThrow();
      expect(() => quoteIdent('a"b')).toThrow();
      expect(() => quoteIdent('Party')).toThrow();
      expect(() => quoteIdent('1col')).toThrow();
      expect(() => quoteIdent('../x')).toThrow();
    });
  });

  describe('buildList', () => {
    it('기본 목록 SQL을 생성하며 취소 행을 제외한다', () => {
      const { text, values } = buildList(partyDef, {}, 0, 50);
      expect(text).toContain('SELECT "id", "status", "row_version", "party_code", "legal_name" FROM app."party"');
      expect(text).toContain('"cancelled_at" IS NULL');
      expect(text).toContain('ORDER BY "created_at" DESC, "id" DESC');
      expect(text).toContain('LIMIT $1 OFFSET $2');
      expect(values).toEqual([50, 0]);
    });

    it('필터 파라미터가 바인딩 변수로 추가된다', () => {
      const { text, values } = buildList(partyDef, { party_code: 'P01' }, 10, 20);
      expect(text).toContain('"cancelled_at" IS NULL AND "party_code" = $1');
      expect(text).toContain('LIMIT $2 OFFSET $3');
      expect(values).toEqual(['P01', 20, 10]);
    });

    it('include_cancelled=true 인 경우 cancelled_at 조건을 제외한다', () => {
      const { text, values } = buildList(partyDef, {}, 0, 50, { includeCancelled: true });
      expect(text).not.toContain('"cancelled_at" IS NULL');
      expect(values).toEqual([50, 0]);
    });
  });

  describe('buildGet', () => {
    it('단건 조회 SQL을 생성한다', () => {
      const { text } = buildGet(partyDef);
      expect(text).toBe('SELECT * FROM app."party" WHERE "id" = $1');
    });
  });

  describe('buildInsert', () => {
    it('INSERT SQL을 생성하고 RETURNING *을 포함한다', () => {
      const cols = ['party_code', 'legal_name', 'normalized_name'];
      const { text } = buildInsert(partyDef, cols);
      expect(text).toContain('INSERT INTO app."party"');
      expect(text).toContain('"company_id", "created_by", "branch_id", "party_code", "legal_name", "normalized_name"');
      expect(text).toContain('app.current_company_id(), $1, $2, $3, $4, $5');
      expect(text).toContain('RETURNING *');
    });
  });

  describe('buildUpdate', () => {
    it('UPDATE SQL을 생성하고 row_version 조건과 증가식을 포함한다', () => {
      const cols = ['legal_name'];
      const { text } = buildUpdate(partyDef, cols);
      expect(text).toContain('UPDATE app."party"');
      expect(text).toContain('SET "legal_name" = $1, "row_version" = "row_version" + 1, "updated_at" = clock_timestamp(), "updated_by" = $2');
      expect(text).toContain('WHERE "id" = $3 AND "row_version" = $4');
      expect(text).toContain('RETURNING *');
    });
  });

  describe('buildTransition', () => {
    it('상태 전이 UPDATE SQL을 생성하고 RETURNING *을 포함한다', () => {
      const { text } = buildTransition(partyDef);
      expect(text).toContain('UPDATE app."party"');
      expect(text).toContain('SET "status" = $1, "row_version" = "row_version" + 1, "updated_at" = clock_timestamp(), "updated_by" = $2');
      expect(text).toContain('WHERE "id" = $3 AND "status" = $4');
      expect(text).toContain('RETURNING *');
    });
  });

  describe('buildCancel', () => {
    it('취소 UPDATE SQL을 생성하고 RETURNING *을 포함한다', () => {
      const { text } = buildCancel(partyDef);
      expect(text).toContain('UPDATE app."party"');
      expect(text).toContain('SET "cancelled_at" = clock_timestamp(), "cancelled_by" = $1, "cancel_reason" = $2, "row_version" = "row_version" + 1, "updated_at" = clock_timestamp(), "updated_by" = $1');
      expect(text).toContain('WHERE "id" = $3 AND "cancelled_at" IS NULL');
      expect(text).toContain('RETURNING *');
    });
  });
});
