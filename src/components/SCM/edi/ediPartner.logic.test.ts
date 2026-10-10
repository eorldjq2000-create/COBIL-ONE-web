import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import {
  EDI_MESSAGES,
  EDI_STATUS_REASONS,
  ediMessageFor,
  statusActions,
  validateConnection,
  buildPatchBody,
  lastTestLabel,
  EdiPartner,
  EdiTransport,
  EdiPartnerStatus,
} from './ediPartner.logic';

describe('ediPartner.logic', () => {
  it('오류 표 전 코드가 존재하고 모르는 코드는 대체 문구를 반환한다', () => {
    expect(ediMessageFor('AUTH_FAILED')).toBe('계정 또는 비밀값이 맞지 않습니다');
    expect(ediMessageFor('TIMEOUT')).toBe('연결 시간이 초과됐습니다');
    expect(ediMessageFor('PARTNER_EXISTS')).toBe('이미 EDI 설정이 있는 거래처입니다');
    expect(ediMessageFor('UNKNOWN_XYZ')).toBe('처리하지 못했습니다(UNKNOWN_XYZ)');
  });

  it('상태 버튼 표: 상태 4 × 전송 방식 3 × last_test·setup_fee 조합 대표 12경우', () => {
    const statuses: EdiPartnerStatus[] = ['SETUP', 'TEST', 'LIVE', 'PAUSED'];
    const transports: EdiTransport[] = ['PORTAL', 'SFTP', 'VAN'];

    let count = 0;
    for (const st of statuses) {
      for (const tr of transports) {
        count++;
        const testOk = count % 2 === 0;
        const isPaid = count % 3 === 0;
        const p: Partial<EdiPartner> = {
          status: st,
          transport: tr,
          last_test: testOk ? { at: '2026-10-09T14:05:00Z', ok: true } : { at: '2026-10-09T14:05:00Z', ok: false },
          setup_fee: { state: isPaid ? 'PAID' : 'UNBILLED' },
          van: tr === 'VAN' ? { provider: 'MOCK' } : undefined,
        };
        const actions = statusActions(p);
        expect(actions).toHaveProperty('toTest');
        expect(actions).toHaveProperty('goLive');
        expect(actions).toHaveProperty('pause');
        expect(actions).toHaveProperty('archive');

        if (st === 'LIVE') {
          expect(actions.pause.enabled).toBe(true);
          expect(actions.archive.enabled).toBe(false);
          expect(actions.archive.reason).toBe(EDI_STATUS_REASONS.PARTNER_LIVE);
        } else {
          expect(actions.pause.enabled).toBe(false);
          expect(actions.archive.enabled).toBe(true);
        }

        if (st === 'TEST' && tr === 'SFTP' && !testOk) {
          expect(actions.goLive.enabled).toBe(false);
          expect(actions.goLive.reason).toBe(EDI_STATUS_REASONS.TEST_REQUIRED);
        }
      }
    }
    expect(count).toBe(12);
  });

  it('validateConnection 경계값 검사', () => {
    const baseSftp = {
      sender_id: 'SENDER1',
      receiver_id: 'RECV1',
      transport: 'SFTP',
      sftp: {
        host: 'edi.example.com',
        port: 22,
        user: 'user',
        path_in: '/in',
        path_out: '/out',
        host_key_sha256: 'SHA256:47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=',
      },
    };
    expect(Object.keys(validateConnection(baseSftp))).toHaveLength(0);

    // 식별자 15자(정상), 16자(초과), 특수문자
    expect(validateConnection({ ...baseSftp, sender_id: '123456789012345' })).toEqual({});
    expect(validateConnection({ ...baseSftp, sender_id: '1234567890123456' }).sender_id).toBe('INVALID_INPUT');
    expect(validateConnection({ ...baseSftp, sender_id: 'ID@#$' }).sender_id).toBe('INVALID_INPUT');

    // 포트 0, 1, 65535, 65536
    expect(validateConnection({ ...baseSftp, sftp: { ...baseSftp.sftp, port: 0 } })['sftp.port']).toBe('INVALID_INPUT');
    expect(validateConnection({ ...baseSftp, sftp: { ...baseSftp.sftp, port: 1 } })).toEqual({});
    expect(validateConnection({ ...baseSftp, sftp: { ...baseSftp.sftp, port: 65535 } })).toEqual({});
    expect(validateConnection({ ...baseSftp, sftp: { ...baseSftp.sftp, port: 65536 } })['sftp.port']).toBe('INVALID_INPUT');

    // 지문 형식
    expect(validateConnection({ ...baseSftp, sftp: { ...baseSftp.sftp, host_key_sha256: 'MD5:abc' } })['sftp.host_key_sha256']).toBe('INVALID_INPUT');
  });

  it('buildPatchBody는 바뀐 칸만 추출하고 rev를 포함한다', () => {
    const partner: EdiPartner = {
      partner_id: 'p1', client_id: 'c1', transport: 'SFTP', sender_id: 'OLD',
      receiver_id: 'OLD_R', format: 'X12_004010', require_lot: false, status: 'SETUP', rev: 3,
    };
    const form = { sender_id: 'NEW', receiver_id: 'OLD_R', transport: 'SFTP', format: 'X12_004010' };
    const patch = buildPatchBody(partner, form);
    expect(patch).toEqual({ rev: 3, sender_id: 'NEW' });
  });

  it('lastTestLabel은 KST 시각과 성공/실패를 올바르게 포맷한다', () => {
    expect(lastTestLabel(null)).toBe('—');
    const label = lastTestLabel({ at: '2026-10-09T05:05:00.000Z', ok: true });
    expect(label).toContain('접속 성공');
    expect(label).toContain('10');
  });

  it('로케일 4개에 logic 파일의 한국어 상수가 모두 키로 존재한다', () => {
    const root = path.resolve(__dirname, '../../../..');
    const locales = ['ko', 'en', 'ja', 'zh'].map((lang) => {
      const p = path.join(root, `src/locales/${lang}.json`);
      return { lang, dict: JSON.parse(fs.readFileSync(p, 'utf8')) };
    });

    const messages = [...Object.values(EDI_MESSAGES), ...Object.values(EDI_STATUS_REASONS)];
    for (const msg of messages) {
      for (const loc of locales) {
        expect(loc.dict[msg], `Missing "${msg}" in ${loc.lang}.json`).toBeDefined();
      }
    }
  });
});
