import { describe, it, expect } from 'vitest';
import { stripJpegExif, isPng, StripJpegError } from './stripJpegExif';

function makeSegment(marker: number, payload: Buffer): Buffer {
  const lenBuf = Buffer.alloc(2);
  lenBuf.writeUInt16BE(payload.length + 2);
  return Buffer.concat([Buffer.from([0xff, marker]), lenBuf, payload]);
}

describe('stripJpegExif', () => {
  const soi = Buffer.from([0xff, 0xd8]);
  const app0 = makeSegment(0xe0, Buffer.from('JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00'));
  const app1Exif = makeSegment(0xe1, Buffer.from('Exif\x00\x00GPS-DATA:lat=37.5,lon=127.0'));
  const app1Xmp = makeSegment(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\x00<x:xmpmeta/>'));
  const sosAndData = Buffer.concat([
    Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06]),
    Buffer.from([0x11, 0x22, 0x33, 0x44]),
    Buffer.from([0xff, 0xd9]),
  ]);

  it('Exif(GPS 문자열 포함)가 있는 최소 JPEG에서 APP1을 제거하고 나머지 바이트를 동일하게 유지한다', () => {
    const input = Buffer.concat([soi, app1Exif, app0, sosAndData]);
    const expected = Buffer.concat([soi, app0, sosAndData]);

    const result = stripJpegExif(input);
    expect(result.includes(Buffer.from('GPS-DATA'))).toBe(false);
    expect(result.equals(expected)).toBe(true);
  });

  it('Exif가 없는 JPEG는 입력 바이트 그대로 반환한다', () => {
    const input = Buffer.concat([soi, app0, sosAndData]);
    const result = stripJpegExif(input);
    expect(result.equals(input)).toBe(true);
  });

  it('APP1이 2개(Exif, XMP) 포함된 경우 둘 다 모두 제거한다', () => {
    const input = Buffer.concat([soi, app1Exif, app1Xmp, app0, sosAndData]);
    const expected = Buffer.concat([soi, app0, sosAndData]);

    const result = stripJpegExif(input);
    expect(result.includes(Buffer.from('GPS-DATA'))).toBe(false);
    expect(result.includes(Buffer.from('xmpmeta'))).toBe(false);
    expect(result.equals(expected)).toBe(true);
  });

  it('PNG 시그니처를 전달하면 NOT_JPEG 에러를 throw한다', () => {
    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    expect(() => stripJpegExif(pngBuf)).toThrowError(StripJpegError);
    expect(() => stripJpegExif(pngBuf)).toThrow('NOT_JPEG');
  });

  it('JPEG 시그니처(FF D8)가 아니면 NOT_JPEG 에러를 throw한다', () => {
    const randomBuf = Buffer.from([0x00, 0x01, 0x02, 0x03]);
    expect(() => stripJpegExif(randomBuf)).toThrow('NOT_JPEG');
  });

  it('세그먼트 길이 필드가 버퍼 범위를 초과하면 MALFORMED_JPEG 에러를 throw한다', () => {
    const badSeg = Buffer.from([0xff, 0xe0, 0xff, 0xff, 0x01, 0x02]);
    const malformed = Buffer.concat([soi, badSeg]);
    expect(() => stripJpegExif(malformed)).toThrowError(StripJpegError);
    expect(() => stripJpegExif(malformed)).toThrow('MALFORMED_JPEG');
  });

  it('세그먼트 길이 필드가 2 미만이면 MALFORMED_JPEG 에러를 throw한다', () => {
    const badSeg = Buffer.from([0xff, 0xe0, 0x00, 0x01]);
    const malformed = Buffer.concat([soi, badSeg]);
    expect(() => stripJpegExif(malformed)).toThrow('MALFORMED_JPEG');
  });

  it('마커 위치에 0xFF가 아닌 바이트가 오면 MALFORMED_JPEG 에러를 throw한다', () => {
    const badBytes = Buffer.from([0x12, 0x34]);
    const malformed = Buffer.concat([soi, badBytes]);
    expect(() => stripJpegExif(malformed)).toThrow('MALFORMED_JPEG');
  });
});

describe('isPng', () => {
  it('PNG 시그니처 8바이트가 일치하면 true를 반환한다', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
    expect(isPng(png)).toBe(true);
  });

  it('버퍼가 아니거나 8바이트 미만, 혹은 시그니처 불일치 시 false를 반환한다', () => {
    expect(isPng(null)).toBe(false);
    expect(isPng('not-a-buffer')).toBe(false);
    expect(isPng(Buffer.from([0x89, 0x50]))).toBe(false);
    expect(isPng(Buffer.from([0xff, 0xd8, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]))).toBe(false);
  });
});
