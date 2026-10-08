import { describe, expect, it, vi } from 'vitest';
import { buildWaybillSheetHtml, printWaybills, resolveWaybillCarrierName } from './printWaybill';
import { formatKstDateTime } from '@/lib/kst';

describe('printWaybill', () => {
  it('거래처명 및 출하번호의 특수문자(<script>, &, ")를 안전하게 이스케이프한다', () => {
    const shipment = {
      shipment_no: 'SHP-"XSS"&001',
      client_name: '<script>alert("xss")</script> & "코빌상사"',
      carrier_name: 'CJ대한통운',
    };
    const waybills = [
      {
        tracking_number: '1234567890',
        boxes: 1,
      },
    ];

    const html = buildWaybillSheetHtml(shipment, waybills);

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('</script>');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &quot;코빌상사&quot;');
    expect(html).toContain('SHP-&quot;XSS&quot;&amp;001');
  });

  it('운송장이 0개일 때 빈 운송장 안내 행을 렌더링하고 오류 없이 처리된다', () => {
    const shipment = {
      shipment_no: 'SHP-EMPTY',
      client_name: '테스트상사',
      total_boxes: 0,
    };

    const html = buildWaybillSheetHtml(shipment, []);

    expect(html).toContain('등록된 운송장 정보가 없습니다.');
    expect(html).toContain('0박스');
    expect(html).toContain('SHP-EMPTY');
  });

  it('운송장이 20개일 때 모든 행과 총 박스 수가 정상 렌더링된다', () => {
    const shipment = {
      shipment_no: 'SHP-20',
      client_name: '대량출하 고객사',
    };
    const waybills = Array.from({ length: 20 }, (_, i) => ({
      tracking_number: `680012345${String(i).padStart(2, '0')}`,
      boxes: 1,
      carrier_code: 'CJ',
    }));

    const html = buildWaybillSheetHtml(shipment, waybills);

    expect(html).toContain('20박스');
    for (let i = 0; i < 20; i++) {
      expect(html).toContain(`680012345${String(i).padStart(2, '0')}`);
    }
  });

  it('운송장 번호에 공백이나 하이픈이 포함되어도 안전하게 표시되고 바코드 SVG를 매핑한다', () => {
    const shipment = {
      shipment_no: 'SHP-DASH',
      client_name: '하이픈고객사',
    };
    const waybills = [
      {
        tracking_number: ' 6800-1234-5678 ',
        boxes: 2,
      },
    ];
    const svgs = {
      '680012345678': '<svg id="svg-clean"></svg>',
    };

    const html = buildWaybillSheetHtml(shipment, waybills, svgs);

    expect(html).toContain('6800-1234-5678');
    expect(html).toContain('<svg id="svg-clean"></svg>');
    expect(html).toContain('2박스');
  });

  it('한글 택배사명과 영문 carrier_code가 모두 한글명으로 올바르게 반영된다', () => {
    expect(resolveWaybillCarrierName(undefined, 'CJ')).toBe('CJ대한통운');
    expect(resolveWaybillCarrierName(undefined, 'HANJIN')).toBe('한진택배');
    expect(resolveWaybillCarrierName(undefined, 'EPOST')).toBe('우체국택배');
    expect(resolveWaybillCarrierName('로젠택배')).toBe('로젠택배');
    expect(resolveWaybillCarrierName(undefined, undefined, '한진')).toBe('한진택배');

    const shipment = {
      shipment_no: 'SHP-CARRIERS',
      client_name: '택배사 테스트',
      carrier_code: 'LOTTE',
    };
    const waybills = [
      { tracking_number: '11111111', carrier_code: 'EPOST', boxes: 1 },
      { tracking_number: '22222222', carrier_name: '우체국택배', boxes: 1 },
    ];

    const html = buildWaybillSheetHtml(shipment, waybills);

    expect(html).toContain('롯데택배');
    expect(html).toContain('우체국택배');
  });

  it('formatKstDateTime 형식으로 날짜 및 시각이 KST 기준 YYYY-MM-DD HH:mm 형태로 출력된다', () => {
    const testDate = new Date('2026-10-08T06:30:00.000Z');
    const expectedKst = formatKstDateTime(testDate);

    const shipment = {
      shipment_no: 'SHP-DATE',
      client_name: '날짜고객',
      shipped_at: testDate,
    };

    const html = buildWaybillSheetHtml(shipment, []);

    expect(html).toContain(expectedKst);
    expect(expectedKst).toBe('2026-10-08 15:30');
  });

  it('printWaybills 호출 시 window.open을 생성하고 인쇄를 트리거한다', async () => {
    const fakeWindow = {
      document: {
        open: vi.fn(),
        write: vi.fn(),
        close: vi.fn(),
      },
      focus: vi.fn(),
      print: vi.fn(),
    };
    const openMock = vi.fn().mockReturnValue(fakeWindow);
    Object.defineProperty(globalThis, 'window', {
      value: { open: openMock },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'document', {
      value: {},
      writable: true,
      configurable: true,
    });

    await printWaybills(
      { shipment_no: 'SHP-PRINT' },
      [{ tracking_number: '1234567890', boxes: 1 }]
    );

    expect(openMock).toHaveBeenCalledWith('', '_blank');
    expect(fakeWindow.document.write).toHaveBeenCalled();
  });
});
