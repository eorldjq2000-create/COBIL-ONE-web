import { describe, it, expect } from 'vitest';
import { POST } from './route';

describe('PortOne Webhook Route (Unified / Moved)', () => {
  it('returns 410 Gone with WEBHOOK_MOVED code', async () => {
    const req = new Request('http://localhost:3000/api/portone/webhook', {
      method: 'POST',
      body: JSON.stringify({ type: 'Transaction.Paid' }),
      headers: { 'Content-Type': 'application/json' },
    });

    const res = await POST(req);
    expect(res.status).toBe(410);

    const body = await res.json();
    expect(body.code).toBe('WEBHOOK_MOVED');
    expect(body.message).toContain('unified into customer app');
  });
});
