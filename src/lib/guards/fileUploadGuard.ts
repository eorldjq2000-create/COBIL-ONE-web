/**
 * FileUploadGuard HOC Middleware for Route Handlers
 * Performs 4-byte header signature validation on incoming files.
 */

import { NextResponse } from 'next/server';

const SIGNATURES: Record<string, string> = {
  'ffd8ff': 'image/jpeg',
  '89504e47': 'image/png',
  '57415645': 'image/webp',
};

export function validateFileHeader(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 4) return false;
  const hexHeader = buffer.slice(0, 4).toString('hex').toLowerCase();
  
  if (hexHeader.startsWith('ffd8ff')) return true; // JPEG
  if (hexHeader.startsWith('89504e47')) return true; // PNG
  if (hexHeader.startsWith('52494646')) return true; // RIFF/WEBP
  
  return false;
}
