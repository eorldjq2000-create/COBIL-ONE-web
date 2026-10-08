/**
 * 바코드 인쇄 포맷 선택 순수 유틸리티
 */
import { isValidGtin } from './gs1';

export type BarcodeFormat = 'EAN13' | 'UPC' | 'EAN8' | 'CODE128';

/**
 * 코드 값에 맞는 바코드 포맷 결정
 * 유효 GTIN-13 -> EAN13
 * 유효 GTIN-12 -> UPC
 * 유효 GTIN-8 -> EAN8
 * 그 외 및 체크디지트 틀린 숫자열 -> CODE128
 */
export function pickBarcodeFormat(code: string): BarcodeFormat {
  if (typeof code !== 'string') {
    return 'CODE128';
  }

  const trimmed = code.trim();
  if (!isValidGtin(trimmed)) {
    return 'CODE128';
  }

  switch (trimmed.length) {
    case 13:
      return 'EAN13';
    case 12:
      return 'UPC';
    case 8:
      return 'EAN8';
    default:
      return 'CODE128';
  }
}
