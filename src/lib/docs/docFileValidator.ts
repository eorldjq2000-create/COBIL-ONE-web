export function validateFileHeader(
  buffer: Uint8Array | Buffer,
  declaredMime: string
): boolean {
  if (!buffer || buffer.length < 4) {
    return false;
  }

  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const mime = (declaredMime || '').toLowerCase().trim();

  // 1. PDF: %PDF- (0x25 0x50 0x44 0x46 0x2d)
  if (mime === 'application/pdf') {
    return (
      bytes.length >= 5 &&
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    );
  }

  // 2. PNG: 0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A
  if (mime === 'image/png') {
    const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return bytes.length >= 8 && pngSignature.every((b, i) => bytes[i] === b);
  }

  // 3. JPEG: 0xFF 0xD8 0xFF
  if (mime === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  // 4. Office OpenXML (docx, xlsx, pptx): PK.. (0x50 0x4B 0x03 0x04)
  const isOfficeOpenXml =
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (isOfficeOpenXml) {
    return (
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04
    );
  }

  // 5. HWP: OLE CFB (0xD0 0xCF 0x11 0xE0 0xA1 0xB1 0x1A 0xE1) 또는 HWP Document File
  if (mime === 'application/x-hwp' || mime === 'application/haansofthwp') {
    const oleSig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
    if (bytes.length >= 8 && oleSig.every((b, i) => bytes[i] === b)) {
      return true;
    }
    // HWP 3.0 / Text: "HWP Document File"
    const hwpText = 'HWP Document File';
    if (bytes.length >= hwpText.length) {
      const match = Array.from(hwpText).every((ch, i) => bytes[i] === ch.charCodeAt(0));
      if (match) return true;
    }
    return false;
  }

  // 6. TXT: 널 바이트(0x00)가 없는 텍스트 파일
  if (mime === 'text/plain') {
    for (let i = 0; i < Math.min(bytes.length, 1024); i++) {
      if (bytes[i] === 0x00) return false;
    }
    return true;
  }

  return false;
}
