import { describe, it, expect } from 'vitest';
import { buildEnvelope, validateX12Envelope } from './x12Envelope';

describe('x12Envelope (§2-3, §8-1)', () => {
  const baseOptions = {
    senderId: 'COBIL_SENDER',
    receiverId: 'PARTNER_RCV',
    controlNumbers: { isa: 1, gs: 10, st: 100 },
    usageIndicator: 'P' as const,
    functionalId: 'SH',
    txType: '856',
    bodySegments: [
      'BSN*00*SHP-001*20261010*1430',
      'HL*1**S',
      'TD5**2*CJ****1234567890',
    ],
    nowMs: 1760088600000,
  };

  it('buildEnvelope 로 생성된 문서는 validateX12Envelope 를 완벽히 통과한다', () => {
    const text = buildEnvelope(baseOptions);
    const res = validateX12Envelope(text);
    expect(res.ok).toBe(true);
    expect(text).toContain('ISA*00*          *00*          *ZZ*COBIL_SENDER   *ZZ*PARTNER_RCV    *');
    expect(text).toContain('GS*SH*COBIL_SENDER*PARTNER_RCV*');
    expect(text).toContain('ST*856*0100');
    expect(text).toContain('SE*5*0100');
    expect(text).toContain('GE*1*10');
    expect(text).toContain('IEA*1*000000001');
  });

  it('X12 문서가 아니거나 길이가 짧으면 NOT_X12 를 반환한다', () => {
    expect(validateX12Envelope('INVALID_TEXT').error?.code).toBe('NOT_X12');
    expect(validateX12Envelope('ISA*00*short').error?.code).toBe('NOT_X12');
    expect(validateX12Envelope('col1,col2,col3\nval1,val2,val3').error?.code).toBe('NOT_X12');
  });

  it('파일당 ISA 가 2개 이상이면 MULTI_ISA_UNSUPPORTED 를 반환한다', () => {
    const text = buildEnvelope(baseOptions);
    const doubleIsa = text + '\n' + text;
    const res = validateX12Envelope(doubleIsa);
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('MULTI_ISA_UNSUPPORTED');
  });

  it('GS 가 2개 이상이면 MULTI_GS_UNSUPPORTED 를 반환한다', () => {
    const text = buildEnvelope(baseOptions);
    const doubleGs = text.replace('GE*1*10~\n', 'GS*SH*COBIL*PARTNER*20261010*1430*11*X*004010~\nGE*1*10~\n');
    const res = validateX12Envelope(doubleGs);
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('MULTI_GS_UNSUPPORTED');
  });

  it('SE 세그먼트 수가 틀리면 CONTROL_MISMATCH 를 반환한다', () => {
    const text = buildEnvelope(baseOptions).replace('SE*5*0100', 'SE*6*0100');
    const res = validateX12Envelope(text);
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('CONTROL_MISMATCH');
  });

  it('SE02 와 ST02 가 불일치하면 CONTROL_MISMATCH 를 반환한다', () => {
    const text = buildEnvelope(baseOptions).replace('SE*5*0100', 'SE*5*9999');
    const res = validateX12Envelope(text);
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('CONTROL_MISMATCH');
  });

  it('GE01(트랜잭션 수)이 틀리면 CONTROL_MISMATCH 를 반환한다', () => {
    const text = buildEnvelope(baseOptions).replace('GE*1*10', 'GE*2*10');
    const res = validateX12Envelope(text);
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('CONTROL_MISMATCH');
  });

  it('GE02 와 GS06 제어번호가 다르면 CONTROL_MISMATCH 를 반환한다', () => {
    const text = buildEnvelope(baseOptions).replace('GE*1*10', 'GE*1*99');
    const res = validateX12Envelope(text);
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('CONTROL_MISMATCH');
  });

  it('IEA02 와 ISA13 제어번호가 다르면 CONTROL_MISMATCH 를 반환한다', () => {
    const text = buildEnvelope(baseOptions).replace('IEA*1*000000001', 'IEA*1*000000999');
    const res = validateX12Envelope(text);
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('CONTROL_MISMATCH');
  });

  it('동일한 ST02 제어번호가 중복되면 DUP_ST_CONTROL 을 반환한다', () => {
    const text = buildEnvelope({
      ...baseOptions,
      bodySegments: [
        'BSN*00*SHP-001*20261010*1430',
        'SE*3*0100',
        'ST*856*0100',
        'BSN*00*SHP-002*20261010*1430',
      ],
    }).replace('GE*1*10', 'GE*2*10');
    const res = validateX12Envelope(text);
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('DUP_ST_CONTROL');
  });

  it('세그먼트 종결자 변형(~, ~\\n, ~\\r\\n, 줄바꿈만)을 모두 지원한다', () => {
    const base = buildEnvelope(baseOptions);
    const crlf = base.replace(/\n/g, '\r\n');
    expect(validateX12Envelope(crlf).ok).toBe(true);

    const noNewline = base.replace(/\n/g, '');
    expect(validateX12Envelope(noNewline).ok).toBe(true);
  });
});
