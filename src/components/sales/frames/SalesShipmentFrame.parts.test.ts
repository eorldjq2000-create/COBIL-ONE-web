import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi } from 'vitest';
import {
  fetchShipments,
  fetchEdiPartners,
  requestAsnPreview,
  requestAsnGenerate,
  SHIPMENTS_URL,
  EDI_PARTNERS_URL,
  ASN_PREVIEW_URL,
  ASN_GENERATE_URL,
} from './SalesShipmentFrame.parts';

describe('SalesShipmentFrame.parts', () => {
  it('parts.ts file contains zero edi856 occurrences', () => {
    const filePath = path.resolve(__dirname, 'SalesShipmentFrame.parts.ts');
    const content = fs.readFileSync(filePath, 'utf8');
    expect(content.includes('edi856')).toBe(false);
  });

  it('fetchShipments sends GET to SHIPMENTS_URL and parses response', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ shipments: [{ id: 's1' }] }),
    });

    const res = await fetchShipments(mockFetch);
    expect(mockFetch).toHaveBeenCalledWith(SHIPMENTS_URL);
    expect(res).toEqual({
      ok: true,
      status: 200,
      data: { shipments: [{ id: 's1' }] },
      code: null,
    });
  });

  it('fetchEdiPartners sends GET to EDI_PARTNERS_URL and parses response', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ partners: [{ id: 'p1' }] }),
    });

    const res = await fetchEdiPartners(mockFetch);
    expect(mockFetch).toHaveBeenCalledWith(EDI_PARTNERS_URL);
    expect(res).toEqual({
      ok: true,
      status: 200,
      data: { partners: [{ id: 'p1' }] },
      code: null,
    });
  });

  it('requestAsnPreview sends POST with shipment_id in JSON body', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ can_generate: true, lines: [] }),
    });

    const res = await requestAsnPreview(mockFetch, 'S1');
    expect(mockFetch).toHaveBeenCalledWith(ASN_PREVIEW_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipment_id: 'S1' }),
    });
    expect(res.ok).toBe(true);
    expect(res.data).toEqual({ can_generate: true, lines: [] });
    expect(res.code).toBeNull();
  });

  it('requestAsnGenerate sends POST with Idempotency-Key and body', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ doc_id: 'DOC1' }),
    });

    const res = await requestAsnGenerate(mockFetch, {
      shipmentId: 'S1',
      planHash: 'hash123',
      idemKey: 'key-abc',
    });

    expect(mockFetch).toHaveBeenCalledWith(ASN_GENERATE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'key-abc',
      },
      body: JSON.stringify({ shipment_id: 'S1', plan_hash: 'hash123' }),
    });
    expect(res).toEqual({
      ok: true,
      status: 201,
      data: { doc_id: 'DOC1' },
      code: null,
    });
  });

  it('handles error response codes: code property preferred over error', async () => {
    const mockFetchWithCode = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: 'Error msg', code: 'CODE_Y' }),
    });
    const res1 = await requestAsnPreview(mockFetchWithCode, 'S1');
    expect(res1).toEqual({
      ok: false,
      status: 409,
      data: null,
      code: 'CODE_Y',
    });

    const mockFetchWithError = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: 'RAW_ERROR' }),
    });
    const res2 = await requestAsnPreview(mockFetchWithError, 'S1');
    expect(res2).toEqual({
      ok: false,
      status: 400,
      data: null,
      code: 'RAW_ERROR',
    });

    const mockFetchNoBody = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => { throw new Error('empty body'); },
    });
    const res3 = await requestAsnPreview(mockFetchNoBody, 'S1');
    expect(res3).toEqual({
      ok: false,
      status: 500,
      data: null,
      code: 'INTERNAL_ERROR',
    });
  });

  it('handles network throw with NETWORK_ERROR and status 0', async () => {
    const mockThrow = vi.fn().mockRejectedValue(new Error('Network failure'));
    const res = await fetchShipments(mockThrow);
    expect(res).toEqual({
      ok: false,
      status: 0,
      data: null,
      code: 'NETWORK_ERROR',
    });
  });
});
