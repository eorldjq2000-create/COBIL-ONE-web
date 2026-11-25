import { describe, it, expect } from 'vitest';
import {
  EXTERNAL_INTEGRATION_IDS,
  ExternalIntegrationError,
  listExternalIntegrations,
  getIntegrationStatus,
  assertIntegrationReady,
} from '../externalIntegrations';

describe('externalIntegrations lock gate', () => {
  it('defines the 4 paid external integrations and defaults all to LOCKED', () => {
    expect(EXTERNAL_INTEGRATION_IDS).toEqual([
      'ai_assistant',
      'codef_hometax',
      'codef_bank',
      'popbill_tax_invoice',
    ]);

    const list = listExternalIntegrations();
    expect(list).toHaveLength(4);
    for (const item of list) {
      expect(item.status).toBe('LOCKED');
      expect(item.requiresByok).toBe(true);
    }
  });

  it('throws EXTERNAL_INTEGRATION_LOCKED for every integration by default', () => {
    for (const id of EXTERNAL_INTEGRATION_IDS) {
      expect(() => assertIntegrationReady(id)).toThrowError(ExternalIntegrationError);
      try {
        assertIntegrationReady(id);
      } catch (err) {
        expect(err).toBeInstanceOf(ExternalIntegrationError);
        const e = err as ExternalIntegrationError;
        expect(e.code).toBe('EXTERNAL_INTEGRATION_LOCKED');
        expect(e.message).toContain('추후 업데이트');
      }
    }
  });

  it('enforces BYOK key presence when unlocked via update flag', () => {
    const config = {
      enabledIntegrations: { ai_assistant: true },
      apiKeys: {},
    };
    const status = getIntegrationStatus('ai_assistant', config);
    expect(status.status).toBe('BYOK_REQUIRED');

    expect(() => assertIntegrationReady('ai_assistant', config)).toThrowError(
      ExternalIntegrationError
    );
    try {
      assertIntegrationReady('ai_assistant', config);
    } catch (err) {
      expect((err as ExternalIntegrationError).code).toBe('BYOK_KEY_REQUIRED');
    }
  });

  it('validates BYOK key format and masks raw key in output', () => {
    const invalidConfig = {
      enabledIntegrations: { ai_assistant: true },
      apiKeys: { ai_assistant: 'bad key' },
    };
    try {
      assertIntegrationReady('ai_assistant', invalidConfig);
      expect.unreachable('should reject invalid key');
    } catch (err) {
      expect((err as ExternalIntegrationError).code).toBe('BYOK_KEY_INVALID');
    }

    const secretKey = 'sk-proj-testkey1234567890';
    const validConfig = {
      enabledIntegrations: { ai_assistant: true, codef_hometax: true },
      apiKeys: {
        ai_assistant: secretKey,
        codef_hometax: 'codef_live_abcdef123456',
      },
    };
    const aiReady = assertIntegrationReady('ai_assistant', validConfig);
    expect(aiReady.status).toBe('READY');
    expect(aiReady.maskedKey).not.toBe(secretKey);
    expect(aiReady.maskedKey).toContain('****');

    const codefReady = assertIntegrationReady('codef_hometax', validConfig);
    expect(codefReady.status).toBe('READY');

    // Other non-enabled integrations remain LOCKED
    expect(() => assertIntegrationReady('popbill_tax_invoice', validConfig)).toThrowError(
      ExternalIntegrationError
    );
  });
});
