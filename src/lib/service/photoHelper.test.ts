import { describe, it, expect } from 'vitest';
import { validatePhotoMeta } from './photoHelper';

describe('photoHelper', () => {
  it('정상 이미지 파일(JPEG, PNG, WEBP, GIF, 10MB 이하)은 유효하다', () => {
    expect(validatePhotoMeta({ size: 1024 * 500, type: 'image/jpeg' }).valid).toBe(true);
    expect(validatePhotoMeta({ size: 1024 * 1024 * 8, type: 'image/png' }).valid).toBe(true);
    expect(validatePhotoMeta({ size: 1024 * 200, type: 'image/webp' }).valid).toBe(true);
    expect(validatePhotoMeta({ size: 1024 * 100, type: 'image/gif' }).valid).toBe(true);
  });

  it('10MB 초과 파일은 거절된다', () => {
    const res = validatePhotoMeta({ size: 10 * 1024 * 1024 + 1, type: 'image/jpeg' });
    expect(res.valid).toBe(false);
    expect(res.error).toContain('10MB');
  });

  it('허용되지 않는 MIME 형식은 거절된다', () => {
    const res = validatePhotoMeta({ size: 1024, type: 'application/pdf' });
    expect(res.valid).toBe(false);
    expect(res.error).toContain('지원되지 않는');
  });

  it('파일 정보가 누락되었거나 크기가 0 이하이면 거절된다', () => {
    expect(validatePhotoMeta(null as any).valid).toBe(false);
    expect(validatePhotoMeta({ size: 0, type: 'image/jpeg' }).valid).toBe(false);
  });
});
