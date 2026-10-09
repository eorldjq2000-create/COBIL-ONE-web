import { describe, it, expect } from 'vitest';
import {
  EdiMappingSchema,
  DEFAULT_EDI_MAPPING,
  resolveEdiMapping,
} from './ediMapping';

describe('ediMapping (§2-4)', () => {
  it('기본 매핑은 표준 X12 004010 기본값을 제공한다', () => {
    expect(DEFAULT_EDI_MAPPING.isa_sender_qualifier).toBe('ZZ');
    expect(DEFAULT_EDI_MAPPING.isa_receiver_qualifier).toBe('ZZ');
    expect(DEFAULT_EDI_MAPPING.isa_version).toBe('00401');
    expect(DEFAULT_EDI_MAPPING.gs_version).toBe('004010');
    expect(DEFAULT_EDI_MAPPING.lin_item_qualifier).toBe('BP');
    expect(DEFAULT_EDI_MAPPING.hl_pack).toBe(false);
    expect(DEFAULT_EDI_MAPPING.po_number_element).toBe(3);
    expect(DEFAULT_EDI_MAPPING.portal_columns.length).toBeGreaterThan(0);
  });

  it('알 수 없는 키가 포함되면 거부한다 (.strict())', () => {
    const invalidMapping = {
      ...DEFAULT_EDI_MAPPING,
      unknown_field: 'NOT_ALLOWED',
    };
    const res = EdiMappingSchema.safeParse(invalidMapping);
    expect(res.success).toBe(false);
  });

  it('포털 컬럼에도 알 수 없는 키가 있으면 거부한다', () => {
    const invalidCol = {
      header: '테스트',
      source: 'test',
      extra_prop: 123,
    };
    const res = EdiMappingSchema.safeParse({
      portal_columns: [invalidCol],
    });
    expect(res.success).toBe(false);
  });

  it('resolveEdiMapping: X12_004010 은 항상 기본 매핑을 반환한다', () => {
    const resolved = resolveEdiMapping('X12_004010', {
      lin_item_qualifier: 'VP',
    });
    expect(resolved.lin_item_qualifier).toBe('BP');
  });

  it('resolveEdiMapping: CUSTOM 은 사용자 지정 매핑을 병합한다', () => {
    const resolved = resolveEdiMapping('CUSTOM', {
      lin_item_qualifier: 'VP',
      hl_pack: true,
      isa_sender_qualifier: '01',
    });
    expect(resolved.lin_item_qualifier).toBe('VP');
    expect(resolved.hl_pack).toBe(true);
    expect(resolved.isa_sender_qualifier).toBe('01');
    expect(resolved.isa_receiver_qualifier).toBe('ZZ');
  });

  it('품번 한정자가 허용 목록(BP, VP, IN) 밖이면 실패한다', () => {
    const res = EdiMappingSchema.safeParse({
      lin_item_qualifier: 'INVALID',
    });
    expect(res.success).toBe(false);
  });
});
