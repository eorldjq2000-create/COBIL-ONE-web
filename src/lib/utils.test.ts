import { describe, expect, it } from 'vitest';
import { validateFileMagicNumber } from '@/utils/fileValidator';
import { generateIdempotencyKey } from '@/utils/idempotency';
import { cleanAmount, sanitizeDate, sanitizeBusinessNumber, maskPII } from '@/utils/ocrSanitizer';
import { parseSwiftTag57Secure } from '@/lib/swift/swiftParser';
import { classifyMerchant } from '@/lib/cardClassifier';

describe('utils/fileValidator - validateFileMagicNumber', () => {
  it('validates JPEG files correctly by magic bytes (FF D8 FF)', () => {
    const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    expect(validateFileMagicNumber(jpegBuffer, 'image/jpeg')).toBe(true);
    expect(validateFileMagicNumber(jpegBuffer, 'image/png')).toBe(false);
  });

  it('validates PNG files correctly by magic bytes (89 50 4E 47 0D 0A 1A 0A)', () => {
    const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    expect(validateFileMagicNumber(pngBuffer, 'image/png')).toBe(true);
    expect(validateFileMagicNumber(pngBuffer, 'image/jpeg')).toBe(false);
  });

  it('validates PDF files correctly by magic bytes (%PDF / 25 50 44 46)', () => {
    const pdfBuffer = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x25, 0xe2, 0xe3]);
    expect(validateFileMagicNumber(pdfBuffer, 'application/pdf')).toBe(true);
  });

  it('rejects buffers shorter than 12 bytes or corrupted files', () => {
    expect(validateFileMagicNumber(Buffer.from([0xff, 0xd8]), 'image/jpeg')).toBe(false);
  });
});

describe('utils/idempotency', () => {
  it('generates a valid UUID v4 format string', () => {
    const key1 = generateIdempotencyKey();
    const key2 = generateIdempotencyKey();

    expect(key1).toBeDefined();
    expect(key2).toBeDefined();
    expect(key1).not.toBe(key2);
    expect(key1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });
});

describe('utils/ocrSanitizer', () => {
  it('cleans and extracts numeric currency amounts', () => {
    expect(cleanAmount('1,250,000원')).toBe(1250000);
    expect(cleanAmount('$3,450.50')).toBe(3450.5);
    expect(cleanAmount(null)).toBeNull();
    expect(cleanAmount('abc')).toBeNull();
  });

  it('sanitizes various date formats into standard YYYY-MM-DD', () => {
    expect(sanitizeDate('2026.08.18')).toBe('2026-08-18');
    expect(sanitizeDate('2026/08/18')).toBe('2026-08-18');
    expect(sanitizeDate('2026-08-18')).toBe('2026-08-18');
    expect(sanitizeDate('invalid-date')).toBeNull();
  });

  it('sanitizes Korean business registration numbers into standard format', () => {
    expect(sanitizeBusinessNumber('1234567890')).toBe('123-45-67890');
    expect(sanitizeBusinessNumber('123-45-67890')).toBe('123-45-67890');
    expect(sanitizeBusinessNumber('12345')).toBeNull();
  });

  it('masks sensitive PII such as resident numbers and account numbers', () => {
    const textWithRrn = '주민번호: 900101-1234567';
    expect(maskPII(textWithRrn)).toBe('주민번호: 900101-*******');

    const textWithAccount = '계좌: 110-382-12345678';
    expect(maskPII(textWithAccount)).toContain('110-382-******');
  });
});

describe('lib/swift/swiftParser', () => {
  it('parses SWIFT MT103 Tag 57A/57D multiline beneficiary bank details securely', () => {
    const rawSwift = `
:20:TRX12345678
:23B:CRED
:32A:260818USD50000,00
:57A:KOEXKRSE
CITIBANK SEOUL
100-100 KOREA
:71A:OUR
-}`;

    const parsed = parseSwiftTag57Secure(rawSwift);
    expect(parsed.isVerified).toBe(true);
    expect(parsed.tag).toBe('57A');
    expect(parsed.bankDetails).toContain('KOEXKRSE');
    expect(parsed.bankDetails).toContain('CITIBANK SEOUL');
  });

  it('returns empty result when Tag 57 is absent', () => {
    const rawSwift = `
:20:TRX12345678
:32A:260818USD50000,00
:71A:OUR`;

    const parsed = parseSwiftTag57Secure(rawSwift);
    expect(parsed.isVerified).toBe(false);
    expect(parsed.bankDetails).toBe('');
  });
});

describe('lib/cardClassifier', () => {
  it('classifies dining expenses into Employee Welfare (811 복리후생비)', () => {
    expect(classifyMerchant('스타벅스 강남점').code).toBe('811');
    expect(classifyMerchant('김밥천국 역삼점').name).toBe('복리후생비(식대)');
    expect(classifyMerchant('GS25 편의점').code).toBe('811');
  });

  it('classifies transportation expenses into Travel & Transportation (812 여비교통비)', () => {
    expect(classifyMerchant('카카오T 택시').code).toBe('812');
    expect(classifyMerchant('코레일 KTX 예매').name).toBe('여비교통비');
  });

  it('classifies office supplies into Consumables (822 소모품비)', () => {
    expect(classifyMerchant('알파문구 본점').code).toBe('822');
    expect(classifyMerchant('쿠팡 사무용품').code).toBe('822');
  });

  it('falls back to Other Miscellaneous (850 기타비용) when unmatched', () => {
    expect(classifyMerchant('알수없는상호9999').code).toBe('850');
    expect(classifyMerchant('알수없는상호9999').name).toBe('잡비');
  });
});
