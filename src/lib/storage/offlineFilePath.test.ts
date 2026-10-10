import { describe, it, expect } from 'vitest';
import { parseOfflineFilePath, OFFLINE_FILE_PATH_REGEX } from './offlineFilePath';

describe('offlineFilePath regex and parser', () => {
  it('정상 경로 (cc, uid, file) 파싱', () => {
    const res = parseOfflineFilePath('offline_uploads/COMP-1/UID-1/ACT-1_photo');
    expect(res).toEqual({ cc: 'COMP-1' });
  });

  it('옛 경로 uid 없음 (cc, file) 파싱', () => {
    const res = parseOfflineFilePath('offline_uploads/COMP-1/ACT-1_photo.jpg');
    expect(res).toEqual({ cc: 'COMP-1' });
  });

  describe('경계 길이 검증', () => {
    it('전체 300자 통과 구성 1건', () => {
      // offline_uploads/ (16) + cc (64) + / (1) + uid (128) + / (1) + file (90) = 300
      const cc = 'A'.repeat(64);
      const uid = 'B'.repeat(128);
      const file = 'C'.repeat(90);
      const path300 = `offline_uploads/${cc}/${uid}/${file}`;
      expect(path300.length).toBe(300);
      expect(parseOfflineFilePath(path300)).toEqual({ cc });
    });

    it('전체 301자 초과 시 null', () => {
      const cc = 'A'.repeat(64);
      const uid = 'B'.repeat(128);
      const file = 'C'.repeat(91);
      const path301 = `offline_uploads/${cc}/${uid}/${file}`;
      expect(path301.length).toBe(301);
      expect(parseOfflineFilePath(path301)).toBeNull();
    });

    it('cc 구간 64자 통과 및 65자 null', () => {
      const cc64 = 'C'.repeat(64);
      const cc65 = 'C'.repeat(65);
      expect(parseOfflineFilePath(`offline_uploads/${cc64}/u1/f1`)).toEqual({ cc: cc64 });
      expect(parseOfflineFilePath(`offline_uploads/${cc65}/u1/f1`)).toBeNull();
    });

    it('uid 구간 128자 통과 및 129자 null', () => {
      const uid128 = 'U'.repeat(128);
      const uid129 = 'U'.repeat(129);
      expect(parseOfflineFilePath(`offline_uploads/COMP-1/${uid128}/f1`)).toEqual({ cc: 'COMP-1' });
      expect(parseOfflineFilePath(`offline_uploads/COMP-1/${uid129}/f1`)).toBeNull();
    });

    it('파일 구간 200자 통과 및 201자 null', () => {
      const file200 = 'F'.repeat(200);
      const file201 = 'F'.repeat(201);
      expect(parseOfflineFilePath(`offline_uploads/c/u/${file200}`)).toEqual({ cc: 'c' });
      expect(parseOfflineFilePath(`offline_uploads/c/u/${file201}`)).toBeNull();
    });
  });

  describe('비정상 및 거부 경로', () => {
    it('상위 경로 탐색 (..) 거부', () => {
      expect(parseOfflineFilePath('offline_uploads/../x/y')).toBeNull();
      expect(parseOfflineFilePath('offline_uploads/COMP-1/../UID/f')).toBeNull();
    });

    it('퍼센트 인코딩 거부 (%2e%2e, %252e%252e)', () => {
      expect(parseOfflineFilePath('offline_uploads/%2e%2e/UID/f')).toBeNull();
      expect(parseOfflineFilePath('offline_uploads/%252e%252e/UID/f')).toBeNull();
    });

    it('절대 경로 거부', () => {
      expect(parseOfflineFilePath('/offline_uploads/COMP-1/UID-1/f')).toBeNull();
    });

    it('다른 컬렉션 경로 거부', () => {
      expect(parseOfflineFilePath('companies/COMP-1/delivery-proofs/S/H/a.jpg')).toBeNull();
    });

    it('끝 슬래시 거부', () => {
      expect(parseOfflineFilePath('offline_uploads/COMP-1/UID-1/')).toBeNull();
    });

    it('마지막 구간이 . 인 경우 거부', () => {
      expect(parseOfflineFilePath('offline_uploads/COMP-1/UID-1/.')).toBeNull();
    });

    it('한글, 공백, 역슬래시 포함 경로 거부', () => {
      expect(parseOfflineFilePath('offline_uploads/COMP-1/UID-1/사진.jpg')).toBeNull();
      expect(parseOfflineFilePath('offline_uploads/COMP-1/UID-1/file name.jpg')).toBeNull();
      expect(parseOfflineFilePath('offline_uploads\\COMP-1\\UID-1\\f.jpg')).toBeNull();
    });

    it('구간 4개 초과 경로 (offline_uploads/a/b/c/d) 거부', () => {
      expect(parseOfflineFilePath('offline_uploads/a/b/c/d')).toBeNull();
    });
  });

  describe('변형 입력 검증', () => {
    it('null, undefined, 숫자, 배열, 빈 문자열 거부', () => {
      expect(parseOfflineFilePath(null)).toBeNull();
      expect(parseOfflineFilePath(undefined)).toBeNull();
      expect(parseOfflineFilePath(12345)).toBeNull();
      expect(parseOfflineFilePath(['offline_uploads/c/u/f'])).toBeNull();
      expect(parseOfflineFilePath({})).toBeNull();
      expect(parseOfflineFilePath('')).toBeNull();
    });

    it('정규식 상수 노출 확인', () => {
      expect(OFFLINE_FILE_PATH_REGEX).toBeInstanceOf(RegExp);
    });
  });
});
