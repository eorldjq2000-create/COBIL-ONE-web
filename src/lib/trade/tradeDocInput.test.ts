import { describe, it, expect } from 'vitest';
import { parseCreateInput, createRequestHash, CreateInput } from './tradeDocInput';
import { TradeDocError } from './tradeDocModel';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

function sampleInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    doc_type: 'BL',
    files: [{ name: 'doc.pdf', mime: 'application/pdf', size_bytes: 1024, sha256: HASH_A }],
    shipment_id: 'ship-123',
    lc_id: 'lc-456',
    ...overrides,
  };
}

describe('tradeDocInput', () => {
  it('parses valid single PDF input and strips extra keys', () => {
    const raw = sampleInput({ extra_key: 'ignore', branch_uid: 'evil', status: 'CONFIRMED' });
    const res = parseCreateInput(raw);
    expect(res.doc_type).toBe('BL');
    expect(res.files).toHaveLength(1);
    expect(res.shipment_id).toBe('ship-123');
    expect(res.lc_id).toBe('lc-456');
    expect((res as any).extra_key).toBeUndefined();
    expect((res as any).branch_uid).toBeUndefined();
    expect((res as any).status).toBeUndefined();
  });

  it('enforces file count limits: 20 OK, 21 TOO_MANY_FILES, 0 INVALID_INPUT', () => {
    const makePngFiles = (cnt: number) =>
      Array.from({ length: cnt }, (_, i) => ({
        name: `img_${i}.png`,
        mime: 'image/png' as const,
        size_bytes: 100,
        sha256: HASH_A,
      }));
    const okRes = parseCreateInput(sampleInput({ files: makePngFiles(20) }));
    expect(okRes.files).toHaveLength(20);

    expect(() => parseCreateInput(sampleInput({ files: makePngFiles(21) }))).toThrowError(
      expect.objectContaining({ code: 'TOO_MANY_FILES' })
    );
    expect(() => parseCreateInput(sampleInput({ files: [] }))).toThrowError(
      expect.objectContaining({ code: 'INVALID_INPUT' })
    );
  });

  it('enforces total bytes 15MB limit and single file 20MiB limit', () => {
    const okTotal = sampleInput({
      files: [{ name: 'doc.pdf', mime: 'application/pdf', size_bytes: 15_000_000, sha256: HASH_A }],
    });
    expect(parseCreateInput(okTotal).files[0].size_bytes).toBe(15_000_000);

    const overTotal = sampleInput({
      files: [{ name: 'doc.pdf', mime: 'application/pdf', size_bytes: 15_000_001, sha256: HASH_A }],
    });
    expect(() => parseCreateInput(overTotal)).toThrowError(
      expect.objectContaining({ code: 'FILE_TOO_LARGE' })
    );

    const overSingle = sampleInput({
      files: [{ name: 'doc.pdf', mime: 'application/pdf', size_bytes: 20 * 1024 * 1024 + 1, sha256: HASH_A }],
    });
    expect(() => parseCreateInput(overSingle)).toThrowError(
      expect.objectContaining({ code: 'FILE_TOO_LARGE' })
    );
  });

  it('validates size_bytes: 1 OK; 0, -1, 1.5, "5", NaN INVALID_INPUT', () => {
    expect(parseCreateInput(sampleInput({ files: [{ name: 'a.png', mime: 'image/png', size_bytes: 1, sha256: HASH_A }] }))).toBeDefined();
    for (const bad of [0, -1, 1.5, '5', NaN]) {
      expect(() => parseCreateInput(sampleInput({ files: [{ name: 'a.png', mime: 'image/png', size_bytes: bad, sha256: HASH_A }] }))).toThrowError(
        expect.objectContaining({ code: 'INVALID_INPUT' })
      );
    }
  });

  it('validates name length: 255 OK; 256, empty INVALID_INPUT', () => {
    expect(parseCreateInput(sampleInput({ files: [{ name: 'x'.repeat(255), mime: 'image/png', size_bytes: 10, sha256: HASH_A }] }))).toBeDefined();
    expect(() => parseCreateInput(sampleInput({ files: [{ name: 'x'.repeat(256), mime: 'image/png', size_bytes: 10, sha256: HASH_A }] }))).toThrowError(
      expect.objectContaining({ code: 'INVALID_INPUT' })
    );
    expect(() => parseCreateInput(sampleInput({ files: [{ name: '', mime: 'image/png', size_bytes: 10, sha256: HASH_A }] }))).toThrowError(
      expect.objectContaining({ code: 'INVALID_INPUT' })
    );
  });

  it('validates sha256: 64 hex OK; 63, 65, uppercase INVALID_INPUT', () => {
    expect(parseCreateInput(sampleInput())).toBeDefined();
    for (const bad of ['a'.repeat(63), 'a'.repeat(65), 'A'.repeat(64)]) {
      expect(() => parseCreateInput(sampleInput({ files: [{ name: 'a.pdf', mime: 'application/pdf', size_bytes: 10, sha256: bad }] }))).toThrowError(
        expect.objectContaining({ code: 'INVALID_INPUT' })
      );
    }
  });

  it('validates mime types and single PDF restriction', () => {
    expect(() => parseCreateInput(sampleInput({ files: [{ name: 'a.gif', mime: 'image/gif', size_bytes: 10, sha256: HASH_A }] }))).toThrowError(
      expect.objectContaining({ code: 'UNSUPPORTED_TYPE' })
    );
    expect(() => parseCreateInput(sampleInput({
      files: [
        { name: '1.pdf', mime: 'application/pdf', size_bytes: 10, sha256: HASH_A },
        { name: '2.pdf', mime: 'application/pdf', size_bytes: 10, sha256: HASH_B },
      ],
    }))).toThrowError(expect.objectContaining({ code: 'UNSUPPORTED_TYPE' }));

    expect(() => parseCreateInput(sampleInput({
      files: [
        { name: '1.pdf', mime: 'application/pdf', size_bytes: 10, sha256: HASH_A },
        { name: '2.png', mime: 'image/png', size_bytes: 10, sha256: HASH_B },
      ],
    }))).toThrowError(expect.objectContaining({ code: 'UNSUPPORTED_TYPE' }));
  });

  it('validates doc_type, shipment_id, and lc_id', () => {
    expect(() => parseCreateInput(sampleInput({ doc_type: 'bl' }))).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT' }));
    expect(() => parseCreateInput(sampleInput({ doc_type: 'XX' }))).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT' }));

    expect(() => parseCreateInput(sampleInput({ shipment_id: '../x' }))).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT' }));
    expect(() => parseCreateInput(sampleInput({ shipment_id: 's'.repeat(129) }))).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT' }));

    expect(parseCreateInput(sampleInput({ lc_id: 'a%20b' })).lc_id).toBe('a%20b');
    expect(() => parseCreateInput(sampleInput({ lc_id: 'a b' }))).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT' }));
  });

  it('ignores prototype pollution attempts and rejects invalid body types', () => {
    const raw = JSON.parse('{"doc_type":"BL","files":[{"name":"1.png","mime":"image/png","size_bytes":10,"sha256":"' + HASH_A + '"}],"__proto__":{"polluted":true}}');
    const res = parseCreateInput(raw);
    expect((res as any).polluted).toBeUndefined();
    expect((Object.prototype as any).polluted).toBeUndefined();

    expect(() => parseCreateInput(null)).toThrow(TradeDocError);
    expect(() => parseCreateInput('string')).toThrow(TradeDocError);
    expect(() => parseCreateInput([])).toThrow(TradeDocError);
    expect(() => parseCreateInput(sampleInput({ files: 'not-array' }))).toThrow(TradeDocError);
    expect(() => parseCreateInput(sampleInput({ files: {} }))).toThrow(TradeDocError);
  });

  it('createRequestHash is deterministic and sensitive to content changes', () => {
    const input1: CreateInput = {
      doc_type: 'BL',
      files: [{ name: 'a.png', mime: 'image/png', size_bytes: 10, sha256: HASH_A }],
      shipment_id: 's1',
      lc_id: null,
    };
    const input2: CreateInput = {
      doc_type: 'BL',
      files: [{ name: 'a.png', mime: 'image/png', size_bytes: 10, sha256: HASH_A }],
      shipment_id: 's1',
      lc_id: null,
    };
    const input3: CreateInput = {
      ...input1,
      files: [{ name: 'a.png', mime: 'image/png', size_bytes: 10, sha256: HASH_A.slice(0, -1) + 'e' }],
    };

    const hash1 = createRequestHash(input1);
    const hash2 = createRequestHash(input2);
    const hash3 = createRequestHash(input3);

    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hash3);
  });
});
