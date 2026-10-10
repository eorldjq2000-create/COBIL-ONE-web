import { describe, it, expect } from 'vitest';
import {
  PORTAL_SOURCES,
  moveColumn,
  addColumn,
  removeColumn,
  validatePortalColumns,
  buildMappingPatch,
  validateCarrierMap,
  buildCarrierPatch,
} from './ediMappingForm.logic';
import { DEFAULT_EDI_MAPPING, EdiMappingSchema } from '@/lib/scm/edi/ediMapping';
import ko from '@/locales/ko.json';
import en from '@/locales/en.json';
import ja from '@/locales/ja.json';
import zh from '@/locales/zh.json';

describe('ediMappingForm.logic', () => {
  describe('PORTAL_SOURCES', () => {
    it('DEFAULT_EDI_MAPPING.portal_columns의 모든 source를 포함한다', () => {
      const definedSources = new Set(PORTAL_SOURCES.map((s) => s.source));
      for (const col of DEFAULT_EDI_MAPPING.portal_columns) {
        expect(definedSources.has(col.source)).toBe(true);
      }
    });
  });

  describe('moveColumn, addColumn, removeColumn', () => {
    const cols = [
      { header: 'A', source: 'po_number' },
      { header: 'B', source: 'qty' },
      { header: 'C', source: 'uom' },
    ];

    it('순서 이동을 정상적으로 수행한다', () => {
      const movedUp = moveColumn(cols, 1, 'UP');
      expect(movedUp.map((c) => c.header)).toEqual(['B', 'A', 'C']);

      const movedDown = moveColumn(cols, 1, 'DOWN');
      expect(movedDown.map((c) => c.header)).toEqual(['A', 'C', 'B']);
    });

    it('경계값(맨 위에서 위로, 맨 아래에서 아래로, 인덱스 초과)에서는 원본 순서를 유지한다', () => {
      const topUp = moveColumn(cols, 0, 'UP');
      expect(topUp.map((c) => c.header)).toEqual(['A', 'B', 'C']);

      const bottomDown = moveColumn(cols, 2, 'DOWN');
      expect(bottomDown.map((c) => c.header)).toEqual(['A', 'B', 'C']);

      const invalidIdx = moveColumn(cols, 10, 'UP');
      expect(invalidIdx.map((c) => c.header)).toEqual(['A', 'B', 'C']);
    });

    it('칸 추가 및 삭제를 수행한다', () => {
      const added = addColumn(cols, { header: 'D', source: 'item_name' });
      expect(added.length).toBe(4);
      expect(added[3].header).toBe('D');

      const removed = removeColumn(added, 1);
      expect(removed.map((c) => c.header)).toEqual(['A', 'C', 'D']);

      const outOfBounds = removeColumn(removed, 99);
      expect(outOfBounds.length).toBe(3);
    });
  });

  describe('validatePortalColumns 경계 검증', () => {
    it('0칸은 거부한다', () => {
      const res = validatePortalColumns([]);
      expect(res.valid).toBe(false);
      expect(res.error).toBe('포털 양식 칸은 최소 1개 이상이어야 합니다');
    });

    it('31칸 초과는 거부한다', () => {
      const manyCols = Array.from({ length: 31 }, (_, i) => ({
        header: `H${i}`,
        source: 'po_number',
      }));
      const res = validatePortalColumns(manyCols);
      expect(res.valid).toBe(false);
      expect(res.error).toBe('포털 양식 칸은 최대 30개까지 설정할 수 있습니다');
    });

    it('중복 header를 거부한다', () => {
      const duplicate = [
        { header: '발주번호', source: 'po_number' },
        { header: '발주번호', source: 'qty' },
      ];
      const res = validatePortalColumns(duplicate);
      expect(res.valid).toBe(false);
      expect(res.error).toContain('중복된 칸 머리글이 있습니다');
    });

    it('표 밖 source를 거부한다', () => {
      const invalidSource = [{ header: '임의', source: 'UNKNOWN_SOURCE' }];
      const res = validatePortalColumns(invalidSource);
      expect(res.valid).toBe(false);
      expect(res.error).toContain('지원하지 않는 원천입니다');
    });

    it('정상 칸은 유효하다', () => {
      const res = validatePortalColumns(DEFAULT_EDI_MAPPING.portal_columns);
      expect(res.valid).toBe(true);
    });
  });

  describe('buildMappingPatch', () => {
    it('결과가 EdiMappingSchema.parse를 완벽히 통과한다', () => {
      const partner = {
        rev: 2,
        mapping: {
          isa_sender_qualifier: 'ZZ',
          isa_receiver_qualifier: 'ZZ',
          lin_item_qualifier: 'VP',
        },
      };
      const cols = [
        { header: '주문번호', source: 'po_number' },
        { header: '수량', source: 'qty' },
      ];

      const patch = buildMappingPatch(partner, cols);
      expect(patch.rev).toBe(2);

      const parsed = EdiMappingSchema.parse(patch.mapping);
      expect(parsed.portal_columns).toEqual(cols);
      expect(parsed.lin_item_qualifier).toBe('VP');
    });
  });

  describe('validateCarrierMap & buildCarrierPatch', () => {
    it('운송사 코드 경계를 검증한다', () => {
      expect(validateCarrierMap([]).valid).toBe(true);

      const validEntries = [
        { key: 'CJ', value: '04' },
        { key: 'HANJIN', value: '05' },
      ];
      expect(validateCarrierMap(validEntries).valid).toBe(true);

      const emptyKey = [{ key: '', value: '04' }];
      expect(validateCarrierMap(emptyKey).valid).toBe(false);

      const longKey = [{ key: 'A'.repeat(21), value: '04' }];
      expect(validateCarrierMap(longKey).valid).toBe(false);

      const dupKey = [
        { key: 'CJ', value: '04' },
        { key: 'CJ', value: '05' },
      ];
      expect(validateCarrierMap(dupKey).valid).toBe(false);

      const over50 = Array.from({ length: 51 }, (_, i) => ({ key: `K${i}`, value: `V${i}` }));
      expect(validateCarrierMap(over50).valid).toBe(false);
    });

    it('buildCarrierPatch가 올바른 매핑 객체를 만든다', () => {
      const entries = [
        { key: 'CJ', value: '04' },
        { key: 'EPOST', value: '01' },
      ];
      const patch = buildCarrierPatch({ rev: 3 }, entries);
      expect(patch.rev).toBe(3);
      expect(patch.carrier_map).toEqual({ CJ: '04', EPOST: '01' });
    });
  });

  describe('한국어 상수 4개 로케일 키 존재', () => {
    it('PORTAL_SOURCES 라벨이 4개 로케일 파일에 모두 존재한다', () => {
      for (const item of PORTAL_SOURCES) {
        expect(ko).toHaveProperty(item.label);
        expect(en).toHaveProperty(item.label);
        expect(ja).toHaveProperty(item.label);
        expect(zh).toHaveProperty(item.label);
      }
    });

    it('오류 메시지 상수가 4개 로케일 파일에 모두 존재한다', () => {
      const messages = [
        '포털 양식 칸은 최소 1개 이상이어야 합니다',
        '포털 양식 칸은 최대 30개까지 설정할 수 있습니다',
        '칸 머리글은 1자 이상 40자 이내여야 합니다',
        '운송사 코드는 최대 50개까지 등록할 수 있습니다',
        '우리 운송사 코드는 1자 이상 20자 이내여야 합니다',
        '거래처 운송사 코드는 1자 이상 20자 이내여야 합니다',
      ];
      for (const msg of messages) {
        expect(ko).toHaveProperty(msg);
        expect(en).toHaveProperty(msg);
        expect(ja).toHaveProperty(msg);
        expect(zh).toHaveProperty(msg);
      }
    });
  });
});
