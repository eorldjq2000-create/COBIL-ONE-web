/**
 * FileUploadGuard HOC Middleware for Route Handlers
 * Performs 4-byte header signature validation on incoming files.
 */

import { NextResponse } from 'next/server';
import { OcrError } from '@/types/ocrErrorTaxonomy';

const SIGNATURES: Record<string, string> = {
  'ffd8ff': 'image/jpeg',
  '89504e47': 'image/png',
  '57415645': 'image/webp',
};

export function validateFileHeader(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 4) {
    throw new OcrError('ERR_OCR_400_CORRUPT', 'File is empty or corrupted');
  }
  const hexHeader = buffer.slice(0, 4).toString('hex').toLowerCase();
  
  if (hexHeader.startsWith('ffd8ff')) return true; // JPEG
  if (hexHeader.startsWith('89504e47')) return true; // PNG
  if (hexHeader.startsWith('52494646')) return true; // RIFF/WEBP
  
  throw new OcrError('ERR_OCR_400_CORRUPT', 'Invalid file signature (Magic Number mismatch)');
}
