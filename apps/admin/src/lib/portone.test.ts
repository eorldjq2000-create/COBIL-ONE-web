import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getPaymentInfoV2, cancelPaymentV2, unschedulePortOnePaymentV2, getPortOneV2Token } from './portone';

describe('PortOne V2 Library (src/lib/portone.ts)', () => {
  const originalEnv = process.env;
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, PORTONE_API_SECRET: 'test_portone_secret_token' };
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.unstubAllGlobals();
  });

  describe('getPortOneV2Token', () => {
    it('throws error if PORTONE_API_SECRET is not configured', () => {
      delete process.env.PORTONE_API_SECRET;
      expect(() => getPortOneV2Token()).toThrow('PortOne V2 API Secret is not configured.');
    });

    it('returns secret token if configured', () => {
      expect(getPortOneV2Token()).toBe('test_portone_secret_token');
    });
  });

  describe('cancelPaymentV2', () => {
    it('calls POST /payments/{paymentId}/cancel with correct URL, method, headers and body', async () => {
      const mockResponseData = {
        cancellation: { id: 'canc_12345', status: 'SUCCEEDED', cancelledAt: '2026-09-25T06:00:00.000Z', totalAmount: 50000, reason: 'Customer refund request' },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockResponseData,
      });

      const paymentId = 'pay_test_001';
      const reason = 'Customer refund request';

      const result = await cancelPaymentV2(paymentId, reason);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.portone.io/payments/pay_test_001/cancel',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'PortOne test_portone_secret_token',
          },
          body: JSON.stringify({ reason: 'Customer refund request' }),
        }
      );
      expect(result).toEqual(mockResponseData);
    });

    it('sends partial cancellation body when opts are provided', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ cancellation: { id: 'canc_part' } }),
      });

      await cancelPaymentV2('pay_part_001', 'TOKEN_REFUND:req_1', {
        amount: 3000,
        currentCancellableAmount: 10000,
      });

      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.portone.io/payments/pay_part_001/cancel',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'PortOne test_portone_secret_token',
          },
          body: JSON.stringify({
            reason: 'TOKEN_REFUND:req_1',
            amount: 3000,
            currentCancellableAmount: 10000,
          }),
        }
      );
    });

    it('asserts byte-for-byte identical body when opts are omitted', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ cancellation: { id: 'canc_exact' } }),
      });

      await cancelPaymentV2('pay_exact_001', 'Customer refund request');
      const callArgs = mockFetch.mock.calls[0];
      expect(callArgs[1].body).toBe('{"reason":"Customer refund request"}');
    });

    it('throws an error if response.ok is false', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        json: async () => ({ message: 'Payment already cancelled or invalid' }),
      });

      await expect(cancelPaymentV2('pay_fail_001', 'Refund fail')).rejects.toThrow(
        'PortOne Cancel Error: Payment already cancelled or invalid'
      );
    });
  });

  describe('unschedulePortOnePaymentV2', () => {
    it('calls DELETE /billing-keys/{billingKey} with correct URL, method and headers', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
      });

      const billingKey = 'billing_key_xyz987';
      const result = await unschedulePortOnePaymentV2(billingKey);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.portone.io/billing-keys/billing_key_xyz987',
        {
          method: 'DELETE',
          headers: {
            'Authorization': 'PortOne test_portone_secret_token',
          },
        }
      );
      expect(result).toEqual({ success: true });
    });

    it('returns { success: true } if billing key is already deleted (not found)', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        json: async () => ({ message: 'Billing key not found' }),
      });

      const result = await unschedulePortOnePaymentV2('billing_key_already_gone');
      expect(result).toEqual({ success: true });
    });

    it('throws an error if response.ok is false and not a "not found" error', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        json: async () => ({ message: 'Internal PG connection error' }),
      });

      await expect(unschedulePortOnePaymentV2('billing_key_err')).rejects.toThrow(
        'PortOne Unschedule Error: Internal PG connection error'
      );
    });
  });

  describe('getPaymentInfoV2', () => {
    it('calls GET /payments/{paymentId} with correct URL, method and headers', async () => {
      const mockPaymentData = {
        id: 'pay_info_001',
        status: 'PAID',
        amount: { total: 50000 },
      };

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockPaymentData,
      });

      const result = await getPaymentInfoV2('pay_info_001');

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.portone.io/payments/pay_info_001',
        {
          method: 'GET',
          headers: {
            'Authorization': 'PortOne test_portone_secret_token',
          },
        }
      );
      expect(result).toEqual(mockPaymentData);
    });

    it('throws error if response is not ok', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        json: async () => ({ message: 'Payment not found' }),
      });

      await expect(getPaymentInfoV2('pay_not_found')).rejects.toThrow(
        'PortOne Payment Info Error: Payment not found'
      );
    });
  });
});
