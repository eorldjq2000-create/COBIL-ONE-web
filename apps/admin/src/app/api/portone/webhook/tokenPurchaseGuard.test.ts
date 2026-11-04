import { describe, it, expect } from 'vitest';
import { POST } from './route';

describe('PortOne Webhook Token Purchase (Moved to Root)', () => {
  it('returns 410 for token purchase webhooks because root app handles them', async () => {
    const req = new Request('http://localhost:3000/api/portone/webhook', {
      method: 'POST',
      body: JSON.stringify({
        type: 'Transaction.Paid',
        data: { paymentId: 'token_pay_456' },
      }),
      headers: { 'Content-Type': 'application/json' },
    });

    const res = await POST(req);
    expect(res.status).toBe(410);
    const body = await res.json();
    expect(body.code).toBe('WEBHOOK_MOVED');
  });
});
