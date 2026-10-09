import { describe, it, expect } from 'vitest';
import {
  validateCreatePartnerInput,
  validateUpdatePartnerInput,
  PartnerInputError,
} from './partnerInput';

describe('partnerInput', () => {
  const validHostKey = 'SHA256:1111111111222222222233333333334444444444555';
  const baseValid = {
    client_id: 'C100',
    transport: 'PORTAL' as const,
    sender_id: 'OURID',
    receiver_id: 'PARTNERID',
    format: 'X12_004010' as const,
  };

  it('passes on valid base input', () => {
    const res = validateCreatePartnerInput(baseValid);
    expect(res.client_id).toBe('C100');
  });

  it('rejects ID over 15 chars or containing #', () => {
    expect(() => validateCreatePartnerInput({ ...baseValid, sender_id: 'A'.repeat(16) }))
      .toThrowError(PartnerInputError);
    expect(() => validateCreatePartnerInput({ ...baseValid, receiver_id: 'BAD#ID' }))
      .toThrowError(PartnerInputError);
  });

  it('rejects SFTP transport without sftp config', () => {
    expect(() => validateCreatePartnerInput({ ...baseValid, transport: 'SFTP' }))
      .toThrowError(PartnerInputError);
  });

  it('rejects invalid ports: 0, 65536, "22"', () => {
    const sftpBase = {
      host: 'sftp.example.com',
      user: 'u',
      path_in: '/in',
      path_out: '/out',
      host_key_sha256: validHostKey,
    };
    for (const port of [0, 65536, '22' as any]) {
      expect(() =>
        validateCreatePartnerInput({ ...baseValid, transport: 'SFTP', sftp: { ...sftpBase, port } })
      ).toThrowError(PartnerInputError);
    }
  });

  it('rejects private IP literals in sftp host and allows public IP or domain', () => {
    const sftp = (host: string) => ({
      host,
      port: 22,
      user: 'u',
      path_in: '/in',
      path_out: '/out',
      host_key_sha256: validHostKey,
    });

    const badHosts = ['10.0.0.5', '192.168.1.1', '127.0.0.1', '::1', '169.254.1.1'];
    for (const h of badHosts) {
      expect(() => validateCreatePartnerInput({ ...baseValid, transport: 'SFTP', sftp: sftp(h) }))
        .toThrowError(PartnerInputError);
    }

    for (const good of ['sftp.example.com', '8.8.8.8']) {
      const res = validateCreatePartnerInput({ ...baseValid, transport: 'SFTP', sftp: sftp(good) });
      expect(res.sftp?.host).toBe(good);
    }
  });

  it('rejects malformed host_key_sha256', () => {
    const sftp = {
      host: 'sftp.example.com',
      port: 22,
      user: 'u',
      path_in: '/in',
      path_out: '/out',
      host_key_sha256: 'MD5:bad',
    };
    expect(() => validateCreatePartnerInput({ ...baseValid, transport: 'SFTP', sftp }))
      .toThrowError(PartnerInputError);
  });

  it('rejects unknown keys in mapping (strict)', () => {
    const mapping = { unknown_key: true };
    expect(() => validateCreatePartnerInput({ ...baseValid, mapping: mapping as any }))
      .toThrowError(PartnerInputError);
  });

  it('rejects carrier_map over 50 entries', () => {
    const carrier_map: Record<string, string> = {};
    for (let i = 0; i < 51; i++) carrier_map[`C${i}`] = `SCAC${i}`;
    expect(() => validateCreatePartnerInput({ ...baseValid, carrier_map }))
      .toThrowError(PartnerInputError);
  });

  it('rejects forbidden fields with FIELD_NOT_ALLOWED in create', () => {
    const forbidden = ['setup_fee', 'status', 'counters', 'has_secret', 'rev'];
    for (const f of forbidden) {
      try {
        validateCreatePartnerInput({ ...baseValid, [f]: 'val' });
        expect.unreachable('Should throw');
      } catch (e: any) {
        expect(e).toBeInstanceOf(PartnerInputError);
        expect(e.code).toBe('FIELD_NOT_ALLOWED');
        expect(e.field).toBe(f);
      }
    }
  });

  it('rejects client_id in update with FIELD_NOT_ALLOWED', () => {
    try {
      validateUpdatePartnerInput({ rev: 1, client_id: 'NEW_C' });
      expect.unreachable('Should throw');
    } catch (e: any) {
      expect(e).toBeInstanceOf(PartnerInputError);
      expect(e.code).toBe('FIELD_NOT_ALLOWED');
      expect(e.field).toBe('client_id');
    }
  });

  it('validates update requiring rev and optional valid action', () => {
    expect(() => validateUpdatePartnerInput({} as any)).toThrowError(PartnerInputError);
    expect(() => validateUpdatePartnerInput({ rev: 0 })).toThrowError(PartnerInputError);
    expect(() => validateUpdatePartnerInput({ rev: 1, action: 'INVALID' as any })).toThrowError(PartnerInputError);
    const valid = validateUpdatePartnerInput({ rev: 1, action: 'TO_TEST', sender_id: 'NEWSENDER' });
    expect(valid.rev).toBe(1);
    expect(valid.action).toBe('TO_TEST');
  });
});
