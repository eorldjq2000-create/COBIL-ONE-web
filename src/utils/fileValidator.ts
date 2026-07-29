export function validateFileMagicNumber(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;

  // JPEG: FF D8 FF
  const isJpeg = buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF;
  
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const isPng = 
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47 &&
    buffer[4] === 0x0D && buffer[5] === 0x0A && buffer[6] === 0x1A && buffer[7] === 0x0A;

  // WEBP: RIFF...WEBP
  const isWebp = 
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 && // RIFF
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50; // WEBP

  if (mimeType === 'image/jpeg' && isJpeg) return true;
  if (mimeType === 'image/png' && isPng) return true;
  if (mimeType === 'image/webp' && isWebp) return true;
  
  // PDF: 25 50 44 46
  const isPdf = buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46;
  if (mimeType === 'application/pdf' && isPdf) return true;

  return false;
}
