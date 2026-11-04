import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import { verifyPortOneWebhookSignature } from './verify';

describe('verifyPortOneWebhookSignature', () => {
  const secretBytes = crypto.randomBytes(32);
  const secretBase64 = secretBytes.toString('base64');
  const webhookSecret = `whsec_${secretBase64}`;

  it('should return error when PORTONE_WEBHOOK_SECRET is missing', () => {
    const result = verifyPortOneWebhookSignature({
      webhookId: 'msg_123',
      webhookTimestamp: Math.floor(Date.now() / 1000).toString(),
      webhookSignature: 'v1,test_sig',
      rawBody: '{"test":true}',
      webhookSecret: undefined,
    });

    expect(result.valid).toBe(false);
    expect(result.status).toBe(500);
  });

  it('should return error when required headers are missing', () => {
    const result = verifyPortOneWebhookSignature({
      webhookId: null,
      webhookTimestamp: null,
      webhookSignature: null,
      rawBody: '{"test":true}',
      webhookSecret,
    });

    expect(result.valid).toBe(false);
    expect(result.status).toBe(401);
  });

  it('should return error when timestamp is expired', () => {
    const expiredTimestamp = (Math.floor(Date.now() / 1000) - 600).toString();
    const result = verifyPortOneWebhookSignature({
      webhookId: 'msg_123',
      webhookTimestamp: expiredTimestamp,
      webhookSignature: 'v1,test_sig',
      rawBody: '{"test":true}',
      webhookSecret,
      toleranceSeconds: 300,
    });

    expect(result.valid).toBe(false);
    expect(result.error).toContain('tolerance');
  });

  it('should successfully verify valid HMAC signature', () => {
    const webhookId = 'msg_valid_123';
    const webhookTimestamp = Math.floor(Date.now() / 1000).toString();
    const rawBody = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: 'pay_123' } });

    const toSign = `${webhookId}.${webhookTimestamp}.${rawBody}`;
    const expectedSig = crypto
      .createHmac('sha256', secretBytes)
      .update(toSign)
      .digest('base64');

    const result = verifyPortOneWebhookSignature({
      webhookId,
      webhookTimestamp,
      webhookSignature: `v1,${expectedSig}`,
      rawBody,
      webhookSecret,
    });

    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('should reject forged or mismatched signature', () => {
    const webhookId = 'msg_valid_123';
    const webhookTimestamp = Math.floor(Date.now() / 1000).toString();
    const rawBody = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: 'pay_123' } });

    const result = verifyPortOneWebhookSignature({
      webhookId,
      webhookTimestamp,
      webhookSignature: `v1,forgedSignatureBase64==`,
      rawBody,
      webhookSecret,
    });

    expect(result.valid).toBe(false);
    expect(result.status).toBe(401);
  });
});
