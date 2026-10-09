const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export class StripJpegError extends Error {
  readonly code: string;
  constructor(code: 'NOT_JPEG' | 'MALFORMED_JPEG', message?: string) {
    super(message ?? code);
    this.name = 'StripJpegError';
    this.code = code;
  }
}

/**
 * PNG 시그니처 확인 (서명 파일 검사용)
 */
export function isPng(buf: unknown): boolean {
  if (!Buffer.isBuffer(buf) || buf.length < 8) {
    return false;
  }
  return buf.subarray(0, 8).equals(PNG_SIGNATURE);
}

/**
 * JPEG 메타데이터에서 APP1 (Exif, XMP 등) 세그먼트를 제거하고
 * 이미지 스캔 데이터 및 기타 마커(APP0, SOS 등)는 그대로 보존한다.
 */
export function stripJpegExif(buf: Buffer): Buffer {
  if (isPng(buf)) {
    throw new StripJpegError('NOT_JPEG');
  }

  if (!Buffer.isBuffer(buf) || buf.length < 2 || buf[0] !== 0xff || buf[1] !== 0xd8) {
    throw new StripJpegError('NOT_JPEG');
  }

  const slices: Buffer[] = [buf.subarray(0, 2)];
  let offset = 2;

  while (offset < buf.length) {
    if (buf[offset] !== 0xff) {
      throw new StripJpegError('MALFORMED_JPEG');
    }

    const markerStart = offset;
    let markerOffset = offset + 1;

    while (markerOffset < buf.length && buf[markerOffset] === 0xff) {
      markerOffset++;
    }

    if (markerOffset >= buf.length) {
      throw new StripJpegError('MALFORMED_JPEG');
    }

    const marker = buf[markerOffset];
    const payloadOffset = markerOffset + 1;

    // SOS (Start of Scan): 스캔 데이터 시작 구간이므로 나머지 전체를 보존하고 종료
    if (marker === 0xda) {
      slices.push(buf.subarray(markerStart));
      break;
    }

    // EOI (End of Image)
    if (marker === 0xd9) {
      slices.push(buf.subarray(markerStart));
      break;
    }

    // 단독 마커 (길이 필드 없음: RST0~RST7 0xD0~0xD7, TEM 0x01)
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      slices.push(buf.subarray(markerStart, payloadOffset));
      offset = payloadOffset;
      continue;
    }

    // 2바이트 길이 필드 검사
    if (payloadOffset + 2 > buf.length) {
      throw new StripJpegError('MALFORMED_JPEG');
    }

    const segLen = buf.readUInt16BE(payloadOffset);
    if (segLen < 2) {
      throw new StripJpegError('MALFORMED_JPEG');
    }

    const segEnd = payloadOffset + segLen;
    if (segEnd > buf.length) {
      throw new StripJpegError('MALFORMED_JPEG');
    }

    // APP1 (0xE1: Exif, XMP) 제거, 다른 마커는 보존
    if (marker !== 0xe1) {
      slices.push(buf.subarray(markerStart, segEnd));
    }

    offset = segEnd;
  }

  return Buffer.concat(slices);
}
