import { describe, it, expect } from 'vitest';
import {
  INTEGRATION_SECTIONS,
  maskSecret,
  type IntegrationSectionKey,
} from './registry';

describe('Integration Registry (ADM-F0 SPEC §1)', () => {
  const EXPECTED_SECTIONS: IntegrationSectionKey[] = [
    'tax_invoice',
    'codef',
    'edi_relay',
    'trade_doc',
    'ai',
    'auto_report',
    'translation',
    'weather',
    'logistics',
    'kill_switches',
    'feature_flags',
  ];

  it('SPEC §1 표에 명시된 11대 섹션이 모두 레지스트리에 존재한다', () => {
    const definedSections = Object.keys(INTEGRATION_SECTIONS);
    for (const section of EXPECTED_SECTIONS) {
      expect(definedSections).toContain(section);
    }
  });

  it('주요 외부 연동 키가 누락 없이 등록되어 있다', () => {
    const taxKeys = INTEGRATION_SECTIONS.tax_invoice.keys.map((k) => k.key);
    expect(taxKeys).toContain('popbill_id');
    expect(taxKeys).toContain('popbill_auth_key_enc');
    expect(taxKeys).toContain('popbill_mode');

    const codefKeys = INTEGRATION_SECTIONS.codef.keys.map((k) => k.key);
    expect(codefKeys).toContain('codef_card_client_id');
    expect(codefKeys).toContain('codef_card_client_secret');
    expect(codefKeys).toContain('codef_public_key');

    const ediKeys = INTEGRATION_SECTIONS.edi_relay.keys.map((k) => k.key);
    expect(ediKeys).toContain('edi_relay_enabled');
    expect(ediKeys).toContain('edi_relay_url');
    expect(ediKeys).toContain('edi_relay_hmac_secret');

    const tradeKeys = INTEGRATION_SECTIONS.trade_doc.keys.map((k) => k.key);
    expect(tradeKeys).toContain('isTradeDocReady');
    expect(tradeKeys).toContain('tradeDocPilot');

    const aiKeys = INTEGRATION_SECTIONS.ai.keys.map((k) => k.key);
    expect(aiKeys).toContain('gemini_enabled');
    expect(aiKeys).toContain('gemini_key');
    expect(aiKeys).toContain('openai_key');
    expect(aiKeys).toContain('upstage_key');

    const weatherKeys = INTEGRATION_SECTIONS.weather.keys.map((k) => k.key);
    expect(weatherKeys).toContain('weather_enabled');
    expect(weatherKeys).toContain('weather_key');
  });

  it('maskSecret 함수는 비밀값 원문을 절대 반환하지 않고 set 및 마지막 4자리만 반환한다', () => {
    expect(maskSecret('')).toEqual({ set: false });
    expect(maskSecret(null)).toEqual({ set: false });
    expect(maskSecret(undefined)).toEqual({ set: false });

    const masked = maskSecret('my_super_secret_api_key_1234');
    expect(masked).toEqual({ set: true, last4: '1234' });
    expect(JSON.stringify(masked)).not.toContain('super_secret');

    const maskedObj = maskSecret({ __masked: true, hasValue: true, last4: '9999' });
    expect(maskedObj).toEqual({ set: true, last4: '9999' });
  });

  it('모든 키 메타데이터는 storage와 customerReadPath 정보를 포함한다', () => {
    for (const section of Object.values(INTEGRATION_SECTIONS)) {
      expect(section.keys.length).toBeGreaterThan(0);
      for (const item of section.keys) {
        expect(item.storage.collection).toBeTruthy();
        expect(item.storage.doc).toBeTruthy();
        expect(item.storage.field).toBeTruthy();
        expect(item.customerReadPath).toBeTruthy();
      }
    }
  });
});
