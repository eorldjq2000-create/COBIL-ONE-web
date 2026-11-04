import { describe, expect, it } from 'vitest';
import { createHometaxMockProvider } from './hometaxMockProvider';

describe('hometaxMockProvider', () => {
  it('checks certificate registration status and popup url', async () => {
    const provider = createHometaxMockProvider();
    const cert = await provider.checkCertificate('1234567890');
    expect(cert.ok).toBe(true);
    if (cert.ok) {
      expect(cert.registered).toBe(true);
      expect(cert.expiration).toBeDefined();
    }

    const popup = await provider.getCertificatePopUpURL('1234567890');
    expect(popup.ok).toBe(true);
    if (popup.ok) {
      expect(popup.url).toContain('CertificatePopup');
    }
  });

  it('handles unregistered certificate mock', async () => {
    const provider = createHometaxMockProvider({ certRegistered: false });
    const cert = await provider.checkCertificate('1234567890');
    expect(cert.ok).toBe(true);
    if (cert.ok) {
      expect(cert.registered).toBe(false);
    }
  });

  it('runs job request, poll state, and search with default items', async () => {
    const provider = createHometaxMockProvider();
    const req = await provider.requestJob('1234567890', 'SALES', '2026-10-01', '2026-12-31');
    expect(req.ok).toBe(true);
    if (!req.ok) return;

    const state = await provider.getJobState('1234567890', req.jobId);
    expect(state.ok).toBe(true);
    if (state.ok) {
      expect(state.status).toBe('COMPLETED');
    }

    const searchRes = await provider.search('1234567890', req.jobId, 1, 10);
    expect(searchRes.ok).toBe(true);
    if (searchRes.ok) {
      expect(searchRes.total).toBeGreaterThan(0);
      expect(searchRes.items[0].kind).toBe('SALES');
      expect(searchRes.items[0].source).toBe('POPBILL_HOMETAX');
    }
  });

  it('simulates step-by-step state transition WAITING -> RUNNING -> COMPLETED', async () => {
    const provider = createHometaxMockProvider({ stepsToComplete: 2 });
    const req = await provider.requestJob('1234567890', 'PURCHASE', '2026-10-01', '2026-12-31');
    if (!req.ok) throw new Error('Job request failed');

    const state1 = await provider.getJobState('1234567890', req.jobId);
    if (state1.ok) expect(state1.status).toBe('RUNNING');

    const state2 = await provider.getJobState('1234567890', req.jobId);
    if (state2.ok) expect(state2.status).toBe('COMPLETED');
  });

  it('handles job failure simulation', async () => {
    const provider = createHometaxMockProvider({ failJob: true });
    const req = await provider.requestJob('1234567890', 'SALES', '2026-10-01', '2026-12-31');
    if (!req.ok) throw new Error('Job request failed');

    const state = await provider.getJobState('1234567890', req.jobId);
    if (state.ok) {
      expect(state.status).toBe('FAILED');
      expect(state.errorReason).toBeDefined();
    }
  });
});
