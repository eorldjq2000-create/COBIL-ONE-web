import { describe, expect, it } from 'vitest';
import { portalTrackingUrl } from './trackingUrl';

describe('portalTrackingUrl', () => {
  const validInvoice = '1234567890';

  it('generates tracking url for CJ대한통운 and its variants', () => {
    const url1 = portalTrackingUrl('CJ대한통운', validInvoice);
    expect(url1).toBeDefined();
    expect(url1).toContain('cjlogistics.com');
    expect(url1).toContain(validInvoice);

    const url2 = portalTrackingUrl('cj대한통운 ', validInvoice);
    expect(url2).toBe(url1);

    const url3 = portalTrackingUrl('CJ Logistics', validInvoice);
    expect(url3).toBe(url1);
  });

  it('generates tracking url for 우체국택배', () => {
    const url = portalTrackingUrl('우체국택배', validInvoice);
    expect(url).toBeDefined();
    expect(url).toContain('epost.go.kr');
    expect(url).toContain(validInvoice);
  });

  it('generates tracking url for 롯데택배', () => {
    const url = portalTrackingUrl('롯데택배', validInvoice);
    expect(url).toBeDefined();
    expect(url).toContain('lotteglogis.com');
    expect(url).toContain(validInvoice);
  });

  it('generates tracking url for 한진', () => {
    const url = portalTrackingUrl('한진', validInvoice);
    expect(url).toBeDefined();
    expect(url).toContain('hanjin.com');
    expect(url).toContain(validInvoice);
  });

  it('generates tracking url for 로젠', () => {
    const url = portalTrackingUrl('로젠', validInvoice);
    expect(url).toBeDefined();
    expect(url).toContain('ilogen.com');
    expect(url).toContain(validInvoice);
  });

  it('generates tracking url for carrier codes (01, 04, 05, 06, 08)', () => {
    expect(portalTrackingUrl('01', validInvoice)).toContain('epost.go.kr');
    expect(portalTrackingUrl('04', validInvoice)).toContain('cjlogistics.com');
    expect(portalTrackingUrl('05', validInvoice)).toContain('hanjin.com');
    expect(portalTrackingUrl('06', validInvoice)).toContain('ilogen.com');
    expect(portalTrackingUrl('08', validInvoice)).toContain('lotteglogis.com');
  });

  it('returns undefined for unknown carrier', () => {
    expect(portalTrackingUrl('모르는 택배사', validInvoice)).toBeUndefined();
    expect(portalTrackingUrl('RandomExpress', validInvoice)).toBeUndefined();
    expect(portalTrackingUrl('', validInvoice)).toBeUndefined();
    expect(portalTrackingUrl(null, validInvoice)).toBeUndefined();
  });

  it('returns undefined for invalid tracking numbers (variations)', () => {
    // spaces
    expect(portalTrackingUrl('CJ대한통운', '123 45678')).toBeUndefined();
    expect(portalTrackingUrl('CJ대한통운', ' 12345678 ')).toBeUndefined();

    // special characters
    expect(portalTrackingUrl('CJ대한통운', '1234#5678')).toBeUndefined();
    expect(portalTrackingUrl('CJ대한통운', '1234@5678')).toBeUndefined();

    // too short (5 chars)
    expect(portalTrackingUrl('CJ대한통운', '12345')).toBeUndefined();

    // too long (31 chars)
    expect(portalTrackingUrl('CJ대한통운', '1234567890123456789012345678901')).toBeUndefined();

    // boundary 6 chars and 30 chars
    expect(portalTrackingUrl('CJ대한통운', '123456')).toBeDefined();
    expect(portalTrackingUrl('CJ대한통운', '123456789012345678901234567890')).toBeDefined();

    // null or undefined
    expect(portalTrackingUrl('CJ대한통운', null)).toBeUndefined();
    expect(portalTrackingUrl('CJ대한통운', undefined)).toBeUndefined();
  });
});
