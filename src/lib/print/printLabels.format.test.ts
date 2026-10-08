import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderBarcodeSvg } from '@/lib/printUtils';
import { pickBarcodeFormat } from '@/lib/barcode/format';

describe('renderBarcodeSvg format and retry', () => {
  let originalDocument: unknown;
  let mockSvgElement: { setAttribute: ReturnType<typeof vi.fn>; outerHTML: string };

  beforeEach(() => {
    originalDocument = globalThis.document;
    mockSvgElement = {
      setAttribute: vi.fn(),
      outerHTML: '<svg class="barcode"></svg>',
    };
    Object.defineProperty(globalThis, 'document', {
      value: {
        createElementNS: vi.fn().mockReturnValue(mockSvgElement),
      },
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'document', {
      value: originalDocument,
      writable: true,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it('13자리 유효 GTIN은 EAN13 포맷으로 전달된다', () => {
    const code = '8801234567893';
    const format = pickBarcodeFormat(code);
    expect(format).toBe('EAN13');

    const jsBarcodeMock = vi.fn();
    const result = renderBarcodeSvg(jsBarcodeMock, code, format);

    expect(jsBarcodeMock).toHaveBeenCalledTimes(1);
    expect(jsBarcodeMock).toHaveBeenCalledWith(
      mockSvgElement,
      code,
      expect.objectContaining({ format: 'EAN13' })
    );
    expect(result).toBe('<svg class="barcode"></svg>');
  });

  it('체크디지트가 틀린 13자리는 pickBarcodeFormat에서 CODE128로 분류된다', () => {
    const code = '8801234567890';
    const format = pickBarcodeFormat(code);
    expect(format).toBe('CODE128');

    const jsBarcodeMock = vi.fn();
    const result = renderBarcodeSvg(jsBarcodeMock, code, format);

    expect(jsBarcodeMock).toHaveBeenCalledTimes(1);
    expect(jsBarcodeMock).toHaveBeenCalledWith(
      mockSvgElement,
      code,
      expect.objectContaining({ format: 'CODE128' })
    );
    expect(result).toBe('<svg class="barcode"></svg>');
  });

  it('7자리 숫자 및 영문 SKU는 CODE128 포맷으로 렌더링된다', () => {
    const codes = ['1234567', 'MAT-001', 'SKU-TEST-99'];
    for (const code of codes) {
      const format = pickBarcodeFormat(code);
      expect(format).toBe('CODE128');

      const jsBarcodeMock = vi.fn();
      const result = renderBarcodeSvg(jsBarcodeMock, code, format);
      expect(jsBarcodeMock).toHaveBeenCalledWith(
        mockSvgElement,
        code,
        expect.objectContaining({ format: 'CODE128' })
      );
      expect(result).toBe('<svg class="barcode"></svg>');
    }
  });

  it('포맷 인자가 생략되면 기본 undefined로 동작하여 format 옵션 없이 호출된다', () => {
    const code = 'SKU-DEFAULT';
    const jsBarcodeMock = vi.fn();
    const result = renderBarcodeSvg(jsBarcodeMock, code);

    expect(jsBarcodeMock).toHaveBeenCalledTimes(1);
    const options = jsBarcodeMock.mock.calls[0][2];
    expect(options).not.toHaveProperty('format');
    expect(result).toBe('<svg class="barcode"></svg>');
  });

  it('JsBarcode가 EAN13 포맷 오류로 예외를 던지면 CODE128로 1회 재시도한다', () => {
    const code = '8801234567890';
    const jsBarcodeMock = vi.fn().mockImplementation((_svg, _val, opts) => {
      if (opts?.format === 'EAN13') {
        throw new Error('Invalid EAN13 barcode');
      }
    });

    const result = renderBarcodeSvg(jsBarcodeMock, code, 'EAN13');

    expect(jsBarcodeMock).toHaveBeenCalledTimes(2);
    expect(jsBarcodeMock.mock.calls[0][2]).toEqual(
      expect.objectContaining({ format: 'EAN13' })
    );
    expect(jsBarcodeMock.mock.calls[1][2]).toEqual(
      expect.objectContaining({ format: 'CODE128' })
    );
    expect(result).toBe('<svg class="barcode"></svg>');
  });

  it('CODE128 1회 재시도까지 실패하면 빈 문자열을 반환한다', () => {
    const code = 'INVALID-ALL';
    const jsBarcodeMock = vi.fn().mockImplementation(() => {
      throw new Error('Rendering completely failed');
    });

    const result = renderBarcodeSvg(jsBarcodeMock, code, 'EAN13');

    expect(jsBarcodeMock).toHaveBeenCalledTimes(2);
    expect(result).toBe('');
  });

  it('document가 없거나 빈 코드인 경우 빈 문자열을 반환한다', () => {
    Object.defineProperty(globalThis, 'document', {
      value: undefined,
      writable: true,
      configurable: true,
    });
    const jsBarcodeMock = vi.fn();
    expect(renderBarcodeSvg(jsBarcodeMock, 'SKU-001')).toBe('');
    expect(renderBarcodeSvg(jsBarcodeMock, '')).toBe('');
  });
});
