/**
 * Adaptive Latency Timeout Calculator for OCR Models
 */

export type OcrDocType = 'business_card' | 'receipt' | 'tax_invoice' | 'certificate';

export function getAdaptiveTimeoutMs(docType: OcrDocType, fileSizeByte: number): number {
  let baseTimeoutMs = 6000; // default 6s

  switch (docType) {
    case 'business_card':
      baseTimeoutMs = 4000; // Fast path 4s
      break;
    case 'receipt':
      baseTimeoutMs = 6000; // 6s
      break;
    case 'tax_invoice':
    case 'certificate':
      baseTimeoutMs = 10000; // Deep scan 10s
      break;
  }

  // Add 2 seconds if file size > 2MB
  if (fileSizeByte > 2 * 1024 * 1024) {
    baseTimeoutMs += 2000;
  }

  return baseTimeoutMs;
}
