import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendSecurityAlert } from './alertWebhook';

describe('utils/alertWebhook', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.DISCORD_WEBHOOK_URL;
    delete process.env.SLACK_WEBHOOK_URL;
  });

  it('safely warns and returns without error when no webhook URL is configured', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await sendSecurityAlert('Unauthorized Access Attempt', { ip: '127.0.0.1' });

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('no webhook URL configured'),
      'Unauthorized Access Attempt',
      expect.anything()
    );

    warnSpy.mockRestore();
  });

  it('posts security alert to Slack and Discord when URLs are configured', async () => {
    process.env.SLACK_WEBHOOK_URL = 'https://hooks.slack.com/services/test';
    process.env.DISCORD_WEBHOOK_URL = 'https://discord.com/api/webhooks/test';

    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    global.fetch = fetchMock;

    await sendSecurityAlert('Brute Force Detected', {
      user_id: 'user-intruder',
      company_code: 'COMP-A',
      ip: '192.168.1.100',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);

    global.fetch = originalFetch;
  });
});
