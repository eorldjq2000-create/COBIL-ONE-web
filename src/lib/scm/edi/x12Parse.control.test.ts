import { describe, it, expect } from 'vitest';
import { parseX12_850 } from './x12Parse';

function make850(o: {
  isa13?: string;
  gs06?: string;
  st02?: string;
  se01?: number;
  se02?: string;
  ge01?: number;
  ge02?: string;
  iea02?: string;
} = {}): string {
  const seg = '~\n';
  const isa13 = o.isa13 ?? '000000001';
  const gs06 = o.gs06 ?? '1';
  const st02 = o.st02 ?? '0001';
  const se02 = o.se02 ?? st02;
  const se01 = o.se01 ?? 5; // ST, BEG, PO1, CTT, SE = 5 segments
  const ge01 = o.ge01 ?? 1;
  const ge02 = o.ge02 ?? gs06;
  const iea02 = o.iea02 ?? isa13;

  return (
    `ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *261010*1200*U*00401*${isa13}*0*P*>${seg}` +
    `GS*PO*SENDER*RECEIVER*20261010*1200*${gs06}*X*004010${seg}` +
    `ST*850*${st02}${seg}` +
    `BEG*00*NE*PO-2026-1**20261010${seg}` +
    `PO1*1*10*EA*12*BP*SKU*SKU-01${seg}` +
    `CTT*1${seg}` +
    `SE*${se01}*${se02}${seg}` +
    `GE*${ge01}*${ge02}${seg}` +
    `IEA*1*${iea02}${seg}`
  );
}

describe('x12Parse 제어번호 및 변형 입력 시험 (§8-1, E-1b)', () => {
  it('SE01(세그먼트 수)이 실제보다 1 많으면 CONTROL_MISMATCH 오류를 반환한다', () => {
    const res = parseX12_850(make850({ se01: 6 }));
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('CONTROL_MISMATCH');
  });

  it('SE02 ≠ ST02 (0001 vs 0002) 이면 CONTROL_MISMATCH 오류를 반환한다', () => {
    const res = parseX12_850(make850({ se02: '0002' }));
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('CONTROL_MISMATCH');
  });

  it('GE01(거래 수)이 틀리면 CONTROL_MISMATCH 오류를 반환한다', () => {
    const res = parseX12_850(make850({ ge01: 2 }));
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('CONTROL_MISMATCH');
  });

  it('IEA02 ≠ ISA13 이면 CONTROL_MISMATCH 오류를 반환한다', () => {
    const res = parseX12_850(make850({ iea02: '000000002' }));
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('CONTROL_MISMATCH');
  });

  it('GE02 ≠ GS06 이면 CONTROL_MISMATCH 오류를 반환한다', () => {
    const res = parseX12_850(make850({ ge02: '2' }));
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('CONTROL_MISMATCH');
  });

  it('ISA 세그먼트만 있는 파일은 error가 있고 docs가 없다 (NOT_X12)', () => {
    const isaOnly = 'ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *261010*1200*U*00401*000000001*0*P*>~';
    const res = parseX12_850(isaOnly);
    expect(res.ok).toBe(false);
    expect(res.error).toBeDefined();
    expect(res.error?.code).toBe('NOT_X12');
    expect(res.docs).toBeUndefined();
  });

  it('0바이트 파일에 receiverId 옵션 지정 시 NOT_X12 오류를 반환한다', () => {
    const res = parseX12_850('', { receiverId: 'X' });
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('NOT_X12');
  });

  it('정상 파일은 docs.length === 1 로 성공한다 (기준선)', () => {
    const res = parseX12_850(make850());
    expect(res.ok).toBe(true);
    expect(res.docs?.length).toBe(1);
  });
});
