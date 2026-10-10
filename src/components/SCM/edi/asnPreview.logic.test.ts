import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import {
  missingInfo,
  previewErrorText,
  lotText,
  idemKeyFor,
  initialAsnState,
  asnReducer,
  buttonsFor,
  transportText,
  type PlanView,
  type AsnState,
} from './asnPreview.logic';

describe('asnPreview.logic', () => {
  const t = (k: string) => `[${k}]`;

  it('missingInfo covers all known codes and unknown fallback', () => {
    const codes = [
      'TRACKING_MISSING', 'CARRIER_MISSING', 'CARRIER_UNMAPPED',
      'SHIP_DATE_MISSING', 'ITEM_UNMAPPED', 'QTY_INVALID',
      'LOT_MISSING', 'LOT_QTY_MISMATCH', 'ID_TOO_LONG',
      'INVALID_CHAR', 'NO_LINES', 'CONTROL_MISMATCH',
    ];
    for (const c of codes) {
      const res = missingInfo(c, t);
      expect(res.message).toBeTruthy();
      expect(res.hint).toBeTruthy();
    }
    const unk = missingInfo('UNKNOWN_CODE', t);
    expect(unk.message).toBe('[확인이 필요한 항목이 있습니다] (UNKNOWN_CODE)');
    expect(unk.hint).toBe('');
  });

  it('previewErrorText covers all codes and unknown fallback', () => {
    const codes = [
      'SHIPMENT_NOT_FOUND', 'SHIPMENT_NOT_SHIPPED', 'PARTNER_NOT_FOUND',
      'PARTNER_PAUSED', 'EDI_PARTNER_NOT_LIVE', 'EDI_FORBIDDEN',
      'ASN_ALREADY_SENT', 'ASN_BLOCKED', 'NETWORK_ERROR',
    ];
    for (const c of codes) {
      expect(previewErrorText(c, t)).toContain('[');
    }
    expect(previewErrorText('SOME_ERR', t)).toBe('[오류가 발생했습니다] (SOME_ERR)');
  });

  it('lotText formats lots with count and handles empty/zero', () => {
    expect(lotText([])).toBe('—');
    expect(lotText(null)).toBe('—');
    expect(lotText([{ lot_number: 'L1', qty: 10 }])).toBe('L1(10)');
    expect(lotText([{ lot_number: 'L1', qty: 60 }, { lot_number: 'L2', qty: 40 }])).toBe('L1(60) L2(40)');
    expect(lotText([{ lot_number: 'L0', qty: 0 }])).toBe('L0(0)');
  });

  it('idemKeyFor reuses key for same pair, throws on invalid chars', () => {
    let uuidSeq = 1;
    const uuid = () => `uuid-${uuidSeq++}`;

    const r1 = idemKeyFor(null, 's1', 'h1', uuid);
    expect(r1.key).toBe('asn-uuid-1');

    const r2 = idemKeyFor(r1.cache, 's1', 'h1', uuid);
    expect(r2.key).toBe('asn-uuid-1');

    const r3 = idemKeyFor(r1.cache, 's1', 'h2', uuid);
    expect(r3.key).toBe('asn-uuid-2');

    const r4 = idemKeyFor(r3.cache, 's2', 'h2', uuid);
    expect(r4.key).toBe('asn-uuid-3');

    expect(() => idemKeyFor(null, 's1', 'h1', () => 'uuid/invalid')).toThrow('INVALID_IDEMPOTENCY_KEY');
  });

  it('asnReducer covers full workflow, double-click lock, and status transitions', () => {
    const dummyPlan: PlanView = {
      lines: [{ line_no: 1, item_id: 'i1', partner_sku: 'p1', qty: 5, lots: [] }],
      missing: [],
      can_generate: true,
      plan_hash: 'h1',
      shipment_id: 's1',
      partner_id: 'p1',
    };

    let st = initialAsnState(null);
    expect(st.phase).toBe('LOADING');

    st = asnReducer(st, { type: 'PREVIEW_OK', plan: dummyPlan });
    expect(st.phase).toBe('READY');

    // Double-click lock: WORK_START changes phase to WORKING
    const working = asnReducer(st, { type: 'WORK_START' });
    expect(working.phase).toBe('WORKING');
    // second WORK_START is ignored
    expect(asnReducer(working, { type: 'WORK_START' })).toBe(working);

    st = asnReducer(working, { type: 'GENERATED', docId: 'doc123' });
    expect(st.docId).toBe('doc123');

    // SEND_RESULT: SENT
    const sent = asnReducer(st, { type: 'SEND_RESULT', outcome: { status: 'SENT', attempts: 1 } });
    expect(sent.phase).toBe('SENT');

    // SEND_RESULT: FAILED
    const sendFailed = asnReducer(st, { type: 'SEND_RESULT', outcome: { status: 'FAILED', attempts: 2, errorCode: 'TIMEOUT' } });
    expect(sendFailed.phase).toBe('SEND_FAILED');
    expect(sendFailed.outcome?.errorCode).toBe('TIMEOUT');

    // BLOCKED transitions
    const blockedPlan: PlanView = { ...dummyPlan, missing: ['NO_LINES'] };
    expect(asnReducer(st, { type: 'PREVIEW_OK', plan: blockedPlan }).phase).toBe('BLOCKED');
    expect(asnReducer(st, { type: 'PREVIEW_OK', plan: { ...dummyPlan, lines: [] } }).phase).toBe('BLOCKED');
    expect(asnReducer(st, { type: 'PREVIEW_OK', plan: { ...dummyPlan, can_generate: false } }).phase).toBe('BLOCKED');

    // WORK_ERR
    expect(asnReducer(working, { type: 'WORK_ERR', code: 'ASN_ALREADY_SENT' }).phase).toBe('ERROR');
    expect(asnReducer(working, { type: 'WORK_ERR', code: 'NET_FAIL' }).phase).toBe('READY');

    // STALE & PORTAL
    expect(asnReducer(st, { type: 'STALE' }).stale).toBe(true);
    const exported = asnReducer(st, { type: 'PORTAL_EXPORTED' });
    expect(exported.exported).toBe(true);
    expect(asnReducer(exported, { type: 'PORTAL_DONE' }).phase).toBe('SENT');
  });

  it('buttonsFor covers SFTP, VAN, PORTAL across phases and canShip', () => {
    const readyState: AsnState = { phase: 'READY', plan: null, docId: null, exported: false, errorCode: null, stale: false, outcome: null };
    const workingState: AsnState = { ...readyState, phase: 'WORKING' };
    const exportedReady: AsnState = { ...readyState, exported: true };

    const bSftp = buttonsFor('SFTP', readyState, true);
    expect(bSftp.send).toEqual({ visible: true, enabled: true });
    expect(bSftp.portal.visible).toBe(false);

    const bVanNoShip = buttonsFor('VAN', readyState, false);
    expect(bVanNoShip.send).toEqual({ visible: true, enabled: false });

    const bWorking = buttonsFor('SFTP', workingState, true);
    expect(bWorking.send).toEqual({ visible: true, enabled: false });

    const bPortal = buttonsFor('PORTAL', readyState, true);
    expect(bPortal.portal).toEqual({ visible: true, enabled: true });
    expect(bPortal.done).toEqual({ visible: false, enabled: true });

    const bPortalExported = buttonsFor('PORTAL', exportedReady, true);
    expect(bPortalExported.done).toEqual({ visible: true, enabled: true });
  });

  it('transportText combines name and localized status', () => {
    expect(transportText('SFTP', 'TEST', t)).toBe('SFTP · [시험]');
    expect(transportText('VAN', 'LIVE', t)).toBe('VAN · [운영]');
    expect(transportText('PORTAL', 'SETUP', t)).toBe('PORTAL');
  });

  it('all t(literal) calls in target files exist in all 4 locales with no dynamic t calls', () => {
    const projectRoot = path.resolve(__dirname, '../../../..');
    const targetFiles = [
      path.resolve(projectRoot, 'src/components/sales/frames/SalesShipmentFrame.tsx'),
      path.resolve(projectRoot, 'src/components/sales/frames/shipmentAsnRows.logic.ts'),
      path.resolve(projectRoot, 'src/components/sales/frames/ShipmentAsnTable.tsx'),
      path.resolve(projectRoot, 'src/components/SCM/edi/AsnPreviewModal.tsx'),
      path.resolve(projectRoot, 'src/components/SCM/edi/asnPreview.logic.ts'),
      path.resolve(projectRoot, 'src/hooks/scm/useAsnPreview.ts'),
    ];

    const locales = ['ko', 'en', 'ja', 'zh'].map((loc) => {
      const p = path.resolve(projectRoot, `src/locales/${loc}.json`);
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    });

    for (const f of targetFiles) {
      if (!fs.existsSync(f)) continue;
      const content = fs.readFileSync(f, 'utf8');

      // Check no dynamic t calls: t(identifier)
      const dynamicMatches = content.match(/\bt\s*\(\s*(?!['"\s])/g);
      expect(dynamicMatches ?? []).toEqual([]);

      // Extract all literals
      const matches = content.matchAll(/\bt\(\s*['"]([^'"]+)['"]\s*\)/g);
      for (const m of matches) {
        const key = m[1];
        for (const locJson of locales) {
          expect(locJson[key], `Missing key [${key}] in locale`).toBeDefined();
        }
      }
    }
  });
});
