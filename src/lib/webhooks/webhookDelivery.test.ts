import crypto from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  nextDeliveryState,
  markEndpointHealth,
  deliverToEndpoint,
} from './webhookDelivery';
import { encryptWebhookSecret, generateWebhookSecret } from './webhookCrypto';
import * as webhookSender from './webhookSender';

describe('webhookDelivery', () => {
  const originalKey = process.env.WEBHOOK_SECRET_KEY;
  let dynamicMasterKey: string;

  beforeEach(() => {
    dynamicMasterKey = crypto.randomBytes(32).toString('hex');
    process.env.WEBHOOK_SECRET_KEY = dynamicMasterKey;
  });

  afterEach(() => {
    process.env.WEBHOOK_SECRET_KEY = originalKey;
    vi.restoreAllMocks();
  });

  describe('nextDeliveryState', () => {
    it('returns DELIVERED when result is ok', () => {
      expect(nextDeliveryState(0, { ok: true })).toBe('DELIVERED');
      expect(nextDeliveryState(3, { ok: true })).toBe('DELIVERED');
    });

    it('returns RETRY when failed and attempts < 4', () => {
      expect(nextDeliveryState(0, { ok: false })).toBe('RETRY'); // 1st attempt
      expect(nextDeliveryState(1, { ok: false })).toBe('RETRY'); // 2nd attempt
      expect(nextDeliveryState(2, { ok: false })).toBe('RETRY'); // 3rd attempt
    });

    it('returns DEAD when failed and attempts >= 4', () => {
      expect(nextDeliveryState(3, { ok: false })).toBe('DEAD'); // 4th attempt
      expect(nextDeliveryState(4, { ok: false })).toBe('DEAD'); // 5th attempt
    });
  });

  describe('markEndpointHealth', () => {
    it('updates failing_since on first failure and skips on subsequent failure', async () => {
      let updateCalls = 0;
      const mockDb = {
        collection: () => ({
          doc: () => ({
            update: async () => { updateCalls++; },
          }),
        }),
      };

      const endpoint: { failing_since?: string | null } = { failing_since: null };

      // 1st failure: failing_since is null -> update 1 time
      await markEndpointHealth(mockDb, 'cobil', 'ep1', endpoint, false);
      expect(updateCalls).toBe(1);
      expect(endpoint.failing_since).toBeTruthy();

      // 2nd failure: failing_since is already set -> update 0 times
      await markEndpointHealth(mockDb, 'cobil', 'ep1', endpoint, false);
      expect(updateCalls).toBe(1);
    });

    it('clears failing_since to null on success if previously failing', async () => {
      let updateCalls = 0;
      let updatedPayload: any = null;
      const mockDb = {
        collection: () => ({
          doc: () => ({
            update: async (data: any) => {
              updateCalls++;
              updatedPayload = data;
            },
          }),
        }),
      };

      const endpoint = { failing_since: '2026-10-08T10:00:00+09:00' };

      // recovery: was failing, now ok -> update to null
      await markEndpointHealth(mockDb, 'cobil', 'ep1', endpoint, true);
      expect(updateCalls).toBe(1);
      expect(updatedPayload).toEqual({ 'endpoints.ep1.failing_since': null });
      expect(endpoint.failing_since).toBeNull();

      // already healthy -> 0 updates
      await markEndpointHealth(mockDb, 'cobil', 'ep1', endpoint, true);
      expect(updateCalls).toBe(1);
    });
  });

  describe('deliverToEndpoint', () => {
    it('returns WEBHOOK_KEY_MISSING with 0 postWebhook calls if master key env is missing', async () => {
      delete process.env.WEBHOOK_SECRET_KEY;
      const postSpy = vi.spyOn(webhookSender, 'postWebhook');

      const endpoint = {
        url: 'https://example.com/webhook',
        secret: 'invalid',
      };

      const res = await deliverToEndpoint({
        cc: 'cobil',
        epId: 'ep1',
        endpoint,
        eventId: 'evt_test_1',
        type: 'shipment.created',
        body: '{"test":true}',
        attemptsBefore: 0,
      });

      expect(postSpy).toHaveBeenCalledTimes(0);
      expect(res.ok).toBe(false);
      expect(res.error).toBe('WEBHOOK_KEY_MISSING');
      expect(res.state).toBe('RETRY');
    });

    it('decrypts secret, signs header, and posts webhook with verified HMAC', async () => {
      const rawSecret = generateWebhookSecret();
      const encryptedSecret = encryptWebhookSecret(rawSecret);

      let capturedHeaders: Record<string, string> = {};
      vi.spyOn(webhookSender, 'postWebhook').mockImplementation(async (_url, _body, headers) => {
        capturedHeaders = headers;
        return { ok: true, status: 200, error: null };
      });

      const endpoint = {
        url: 'https://example.com/hook',
        secret: encryptedSecret,
      };

      const eventId = 'evt_verify_sig';
      const body = '{"hello":"world"}';

      const res = await deliverToEndpoint({
        cc: 'cobil',
        epId: 'ep1',
        endpoint,
        eventId,
        type: 'shipment.created',
        body,
        attemptsBefore: 0,
      });

      expect(res.ok).toBe(true);
      expect(res.state).toBe('DELIVERED');

      // Independent HMAC signature verification
      const msgId = capturedHeaders['webhook-id'];
      const tsSec = capturedHeaders['webhook-timestamp'];
      const sigHeader = capturedHeaders['webhook-signature'];
      expect(sigHeader.startsWith('v1,')).toBe(true);
      const receivedSig = sigHeader.slice(3);

      const secretRawB64 = rawSecret.slice('whsec_'.length);
      const expectedSig = crypto
        .createHmac('sha256', Buffer.from(secretRawB64, 'base64'))
        .update(`${msgId}.${tsSec}.${body}`)
        .digest('base64');

      expect(receivedSig).toBe(expectedSig);
    });
  });
});
