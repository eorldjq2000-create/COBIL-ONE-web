import { describe, it, expect } from 'vitest';
import { parseX12_850, computeInbound850DocId } from './x12Parse';
import { SalesOrderPayloadSchema } from '@/validators/scm.schema';

function make850(o: any = {}): string {
  const el = o.el ?? '*';
  const seg = o.seg ?? '~\n';
  const sPad = (o.sender ?? 'SENDER').padEnd(15, ' ');
  const rPad = (o.receiver ?? 'RECEIVER').padEnd(15, ' ');
  const isaV = o.isaVer ?? '00401';
  const gsV = o.gsVer ?? '004010';
  const gsType = o.gsType ?? 'PO';
  const stType = o.stType ?? '850';

  let s = (o.bom ? '\uFEFF' : '') +
    `ISA${el}00${el}          ${el}00${el}          ${el}ZZ${el}${sPad}${el}ZZ${el}${rPad}${el}261010${el}1200${el}U${el}${isaV}${el}000000001${el}0${el}P${el}>${seg}` +
    `GS${el}${gsType}${el}${sPad.trim()}${el}${rPad.trim()}${el}20261010${el}1200${el}1${el}X${el}${gsV}${seg}`;

  const stCount = o.stCount ?? 1;
  for (let i = 1; i <= stCount; i++) {
    const stCtrl = String(i).padStart(4, '0');
    const poNum = o.po !== undefined ? o.po : `PO-2026-${i}`;
    const bodySegs: string[] = [`BEG${el}00${el}NE${el}${poNum}${el}${el}20261010`];
    if (o.cur) bodySegs.push(`CUR${el}BY${el}${o.cur}`);
    if (o.dtm !== undefined) {
      if (o.dtm) bodySegs.push(`DTM${el}002${el}${o.dtm}`);
    } else {
      bodySegs.push(`DTM${el}002${el}20261020`);
    }
    bodySegs.push(o.n1 ? `N1${el}ST${el}${o.n1}${el}92${el}CODE1` : `N1${el}ST${el}한국상사${el}92${el}12345`);
    const poLines = o.lines ?? [{ no: 1, qty: '10', price: '12', sku: 'SKU-01' }];
    poLines.forEach((l: any) => bodySegs.push(`PO1${el}${l.no}${el}${l.qty}${el}EA${el}${l.price}${el}BP${el}SKU${el}${l.sku}`));
    if (o.extraSegments) o.extraSegments.forEach((es: string) => bodySegs.push(es));

    const segCount = bodySegs.length + 2;
    s += `ST${el}${stType}${el}${stCtrl}${seg}` + bodySegs.join(seg) + seg + `SE${el}${segCount}${el}${stCtrl}${seg}`;
  }
  s += `GE${el}${stCount}${el}1${seg}IEA${el}1${el}000000001${seg}`;
  return s;
}

describe('x12Parse (§8-1, §2-13 A/B/H)', () => {
  it('표준 샘플을 100% 필드 단위로 정확히 해석한다', () => {
    const res = parseX12_850(make850(), { receiverId: 'RECEIVER', senderId: 'SENDER' });
    expect(res.ok).toBe(true);
    if (res.ok && res.docs) {
      expect(res.docs.length).toBe(1);
      const d = res.docs[0];
      expect(d.po_number).toBe('PO-2026-1');
      expect(d.po_date).toBe('2026-10-10');
      expect(d.delivery_date).toBe('2026-10-20');
      expect(d.ship_to?.name).toBe('한국상사');
      expect(d.lines[0]).toEqual({ line_no: 1, partner_sku: 'SKU-01', qty: 10, uom: 'EA', unit_price: 12 });
    }
  });

  it('세그먼트 종결자 변형(~, ~\\n, ~\\r\\n, \\n)과 구분자(|, ^), BOM, 공백을 수용한다', () => {
    expect(parseX12_850(make850({ seg: '~' })).ok).toBe(true);
    expect(parseX12_850(make850({ seg: '~\r\n' })).ok).toBe(true);
    expect(parseX12_850(make850({ el: '|' })).ok).toBe(true);
    expect(parseX12_850(make850({ el: '^' })).ok).toBe(true);
    expect(parseX12_850(make850({ bom: true })).ok).toBe(true);
    expect(parseX12_850('   ' + make850() + '   ').ok).toBe(true);
  });

  it('한 GS 에 ST 3개는 3건의 문서로 반환한다', () => {
    const res = parseX12_850(make850({ stCount: 3 }));
    expect(res.ok).toBe(true);
    if (res.ok && res.docs) expect(res.docs.length).toBe(3);
  });

  it('봉투 및 제어번호 불일치를 거부한다', () => {
    expect(parseX12_850(make850() + '\n' + make850()).error?.code).toBe('MULTI_ISA_UNSUPPORTED');
    expect(parseX12_850(make850().replace('GE*1*1', 'GE*2*1')).error?.code).toBe('CONTROL_MISMATCH');
    expect(parseX12_850('CSV,FILE,NOT_X12\n1,2,3').error?.code).toBe('NOT_X12');
    expect(parseX12_850('', {}).error?.code).toBe('NOT_X12');
    expect(parseX12_850(make850({ receiver: 'OTHER' }), { receiverId: 'RECEIVER' }).error?.code).toBe('RECEIVER_MISMATCH');
    expect(parseX12_850(make850({ sender: 'OTHER' }), { senderId: 'SENDER' }).error?.code).toBe('SENDER_MISMATCH');
    expect(parseX12_850(make850({ gsType: 'IN' })).error?.code).toBe('NOT_850');
    expect(parseX12_850(make850({ stType: '810' })).error?.code).toBe('NOT_850');
    expect(parseX12_850(make850({ isaVer: '00501' })).error?.code).toBe('VERSION_UNSUPPORTED');
  });

  it('수량과 단가의 정수 규칙 및 통화/날짜/중복줄 검증을 통과한다', () => {
    // 수량 정수 변형: 10.0 -> 10 통과, 10.5 거부, -1 거부
    const pass10 = parseX12_850(make850({ lines: [{ no: 1, qty: '10.0', price: '12', sku: 'A' }] }));
    expect(pass10.ok && pass10.docs?.[0]?.lines[0].qty).toBe(10);
    expect(parseX12_850(make850({ lines: [{ no: 1, qty: '10.5', price: '12', sku: 'A' }] })).error?.code).toBe('QTY_NOT_INTEGER');
    expect(parseX12_850(make850({ lines: [{ no: 1, qty: '-1', price: '12', sku: 'A' }] })).error?.code).toBe('QTY_INVALID');

    // 단가 원 단위 정수: 12.0 -> 12 통과, 12.5 거부, 12.345 거부
    const passPrice = parseX12_850(make850({ lines: [{ no: 1, qty: '10', price: '12.0', sku: 'A' }] }));
    expect(passPrice.ok && passPrice.docs?.[0]?.lines[0].unit_price).toBe(12);
    expect(parseX12_850(make850({ lines: [{ no: 1, qty: '10', price: '12.5', sku: 'A' }] })).error?.code).toBe('PRICE_NOT_INTEGER');
    expect(parseX12_850(make850({ lines: [{ no: 1, qty: '10', price: '12.345', sku: 'A' }] })).error?.code).toBe('PRICE_NOT_INTEGER');

    // 통화 및 날짜 오류
    expect(parseX12_850(make850({ cur: 'USD' })).error?.code).toBe('CURRENCY_UNSUPPORTED');
    expect(parseX12_850(make850({ dtm: '20261340' })).error?.code).toBe('INVALID_DATE');

    // 같은 PO1 줄 번호 중복
    const dupLines = [{ no: 1, qty: '1', price: '10', sku: 'A' }, { no: 1, qty: '2', price: '20', sku: 'B' }];
    expect(parseX12_850(make850({ lines: dupLines })).error?.code).toBe('DUP_LINE_NUMBER');
  });

  it('PO1 200줄 통과 및 SalesOrderPayloadSchema 통과, 201줄 TOO_MANY_LINES 거부', () => {
    const lines200 = Array.from({ length: 200 }, (_, i) => ({ no: i + 1, qty: 1, price: 1000, sku: `SKU-${i + 1}` }));
    const res200 = parseX12_850(make850({ lines: lines200 }));
    expect(res200.ok).toBe(true);
    if (res200.ok && res200.docs) {
      const payload = {
        idempotency_key: '00000000-0000-0000-0000-000000000000',
        client_id: 'CLIENT_01',
        client_name: '고객사',
        branch_id: 'BRANCH_01',
        delivery_date: res200.docs[0].delivery_date || '2026-10-20',
        items: res200.docs[0].lines.map((l) => ({ item_id: l.partner_sku, item_name: l.partner_sku, quantity: l.qty, price: l.unit_price })),
      };
      expect(SalesOrderPayloadSchema.safeParse(payload).success).toBe(true);
    }

    const lines201 = Array.from({ length: 201 }, (_, i) => ({ no: i + 1, qty: 1, price: 1000, sku: `SKU-${i + 1}` }));
    expect(parseX12_850(make850({ lines: lines201 })).error?.code).toBe('TOO_MANY_LINES');
  });

  it('BEG03 빈칸 문서의 IN850ERR_ ID 결정성 및 재업로드 일치 검증', () => {
    const emptyPo = make850({ po: '' });
    const res = parseX12_850(emptyPo, { partnerId: 'PTR01' });
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('BEG03_EMPTY');
    const id1 = res.error?.doc_id;
    expect(id1).toMatch(/^IN850ERR_PTR01_[a-f0-9]{24}_1$/);
    const id2 = computeInbound850DocId('PTR01', '', emptyPo, 1);
    expect(id1).toBe(id2);
  });

  it('업로드 바이트 상한(819,200 통과 / 819,201 거부 / 다바이트 초과 / 잘못된 UTF-8) 검증', () => {
    const exactBuf = Buffer.alloc(819200, 32);
    const exactStr = make850();
    exactBuf.write(exactStr, 0, 'utf8');
    expect(parseX12_850(exactBuf).ok).toBe(true);

    const overBuf = Buffer.alloc(819201, 32);
    expect(parseX12_850(overBuf).error?.code).toBe('PAYLOAD_TOO_LARGE');

    const koreanOver = '한'.repeat(300000); // 900,000 바이트 > 819,200
    expect(parseX12_850(koreanOver).error?.code).toBe('PAYLOAD_TOO_LARGE');

    const invalidUtf8 = Buffer.from([0xff, 0xfe, 0x00]);
    expect(parseX12_850(invalidUtf8).error?.code).toBe('INVALID_ENCODING');
  });
});
