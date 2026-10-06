import { describe, it, expect } from 'vitest';
import { toRows, toCsv, EXPORT_SPECS } from './entityExport';

describe('entityExport pure functions', () => {
  it('includes UTF-8 BOM at the beginning of CSV', () => {
    const rows = [['코드', '이름'], ['A01', '사과']];
    const csv = toCsv(rows);
    expect(csv.charCodeAt(0)).toBe(0xFEFF);
    expect(csv.startsWith('\uFEFF')).toBe(true);
  });

  it('escapes comma, double quote, and newlines per RFC 4180', () => {
    const rows = [
      ['col1', 'col2', 'col3'],
      ['홍길동,김철수', 'He said "Hello"', 'Line 1\nLine 2'],
    ];
    const csv = toCsv(rows);
    expect(csv).toContain('"홍길동,김철수"');
    expect(csv).toContain('"He said ""Hello"""');
    expect(csv).toContain('"Line 1\nLine 2"');
  });

  it('prevents formula injection by prepending single quote for =, +, -, @', () => {
    const rows = [
      ['Formula1', 'Formula2', 'Formula3', 'Formula4'],
      ['=SUM(A1:B1)', '+1234', '-cmd /c calc', '@calc'],
    ];
    const csv = toCsv(rows);
    expect(csv).toContain("'=SUM(A1:B1)");
    expect(csv).toContain("'+1234");
    expect(csv).toContain("'-cmd /c calc");
    expect(csv).toContain("'@calc");
  });

  it('uses \\r\\n as line delimiter and handles null/undefined values cleanly', () => {
    const rows = [
      ['H1', 'H2'],
      ['V1', null],
      ['V2', undefined as any],
    ];
    const csv = toCsv(rows);
    const bodyWithoutBom = csv.slice(1);
    const lines = bodyWithoutBom.split('\r\n');
    expect(lines[0]).toBe('H1,H2');
    expect(lines[1]).toBe('V1,');
    expect(lines[2]).toBe('V2,');
  });

  it('excludes sensitive and internal fields (accounts, resident id, internal flags)', () => {
    const docs = [
      {
        id: 'doc-1',
        data: {
          sku_code: 'SKU-001',
          item_name: '테스트 품목',
          account_number: '123-456-7890',
          resident_id: '900101-1234567',
          _internal_memo: '비공개 메모',
          user_uids: ['uid1', 'uid2'],
          password_hash: 'secret',
        },
      },
    ];

    const rows = toRows('items', docs);
    const headers = rows[0] as string[];
    const values = rows[1] as (string | number | null)[];

    expect(headers).toContain('품목코드');
    expect(headers).toContain('품목명');
    expect(headers).not.toContain('account_number');
    expect(headers).not.toContain('resident_id');
    expect(headers).not.toContain('_internal_memo');

    const csv = toCsv(rows);
    expect(csv).not.toContain('123-456-7890');
    expect(csv).not.toContain('900101-1234567');
    expect(csv).not.toContain('비공개 메모');
    expect(csv).not.toContain('secret');
  });

  it('formats dates into KST YYYY-MM-DD HH:mm format', () => {
    // 2026-10-06T00:00:00Z == 2026-10-06 09:00 KST
    const dateUtc = new Date('2026-10-06T00:00:00.000Z');
    const docs = [
      {
        id: 'so-1',
        data: {
          order_number: 'SO-2026-001',
          client_name: '고객사A',
          created_at: dateUtc,
        },
      },
    ];

    const rows = toRows('sales-orders', docs);
    const createdAtIdx = (rows[0] as string[]).indexOf('등록일시');
    expect(createdAtIdx).toBeGreaterThanOrEqual(0);
    expect(rows[1][createdAtIdx]).toBe('2026-10-06 09:00');
  });

  it('supports all 5 entity types with appropriate headers', () => {
    const entities = ['items', 'clients', 'sales-orders', 'purchase-orders', 'journal-entries'] as const;
    for (const ent of entities) {
      const rows = toRows(ent, []);
      expect(rows.length).toBe(1);
      expect(rows[0].length).toBe(EXPORT_SPECS[ent].columns.length);
      expect(rows[0][0]).toBe(EXPORT_SPECS[ent].columns[0].header);
    }
  });
});
