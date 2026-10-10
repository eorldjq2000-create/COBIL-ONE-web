import { describe, it, expect } from 'vitest';
import {
  toMs,
  asnCellFor,
  buildShipmentAsnRows,
  asnCellLabel,
  type AsnCell,
} from './shipmentAsnRows.logic';

describe('shipmentAsnRows.logic', () => {
  it('toMs parses various valid inputs and returns null for invalid', () => {
    expect(toMs(1690000000000)).toBe(1690000000000);
    expect(toMs({ _seconds: 1690000000 })).toBe(1690000000000);
    expect(toMs({ seconds: 1690000000 })).toBe(1690000000000);
    expect(toMs(new Date(1690000000000).toISOString())).toBe(1690000000000);

    expect(toMs(null)).toBeNull();
    expect(toMs(undefined)).toBeNull();
    expect(toMs('')).toBeNull();
    expect(toMs(0)).toBeNull();
    expect(toMs(-100)).toBeNull();
    expect(toMs(NaN)).toBeNull();
    expect(toMs('not-a-date')).toBeNull();
    expect(toMs({})).toBeNull();
  });

  it('buildShipmentAsnRows filters status, preserves order, matches partner', () => {
    const shipments = [
      { id: 's1', status: 'SHIPPED', client_id: 'c1', carrier_code: 'CJ', items: [{ item_id: 'i1', item_name: 'P1' }] },
      { id: 's2', status: 'READY', client_id: 'c1' },
      { id: 's3', status: 'PARTIAL_SHIPPED', client_id: 'c2', carrier_name: 'Logis' },
      { id: 's4', status: 'CANCELED', client_id: 'c1' },
      { id: 's5', status: 'DELIVERED', client_id: 'c3' },
    ];
    const partners = [
      { id: 'p1', client_id: 'c1', transport: 'SFTP', status: 'LIVE', client_name: 'Client 1' },
      { id: 'p2_old', client_id: 'c2', transport: 'VAN', status: 'LIVE', archived_at: 1000 },
      { id: 'p2_new', client_id: 'c2', transport: 'PORTAL', status: 'SETUP', client_name: 'Client 2' },
    ];

    const rows = buildShipmentAsnRows(shipments, partners, true);
    expect(rows.map((r) => r.id)).toEqual(['s1', 's3', 's5']);
    expect(rows[0].partner?.partner_id).toBe('p1');
    expect(rows[0].carrier_label).toBe('CJ');
    expect(rows[0].item_names).toEqual({ i1: 'P1' });

    // s3 matches p2_new (p2_old was archived)
    expect(rows[1].partner?.partner_id).toBe('p2_new');
    expect(rows[1].carrier_label).toBe('Logis');

    // s5 has no partner in list
    expect(rows[2].partner).toBeNull();
    expect(rows[2].carrier_label).toBe('');
    expect(rows[2].asn.kind).toBe('NONE');
  });

  it('asnCellFor covers partner status, canShip, and edi statuses', () => {
    const livePartner = { id: 'p_live', status: 'LIVE' };
    const setupPartner = { id: 'p_setup', status: 'SETUP' };
    const pausedPartner = { id: 'p_paused', status: 'PAUSED' };
    const unknownPartner = { id: 'p_unk', status: 'UNKNOWN' };

    // Partner null -> NONE
    expect(asnCellFor(null, null, true)).toEqual({ kind: 'NONE' });

    // No edi status / GENERATED
    expect(asnCellFor(null, livePartner, true)).toEqual({ kind: 'SEND', partnerId: 'p_live', docId: null });
    expect(asnCellFor(null, livePartner, false)).toEqual({ kind: 'NONE' });
    expect(asnCellFor({ status: 'GENERATED', doc_id: 'd1' }, livePartner, true)).toEqual({ kind: 'SEND', partnerId: 'p_live', docId: 'd1' });
    expect(asnCellFor(null, setupPartner, true)).toEqual({ kind: 'PARTNER_SETUP' });
    expect(asnCellFor(null, pausedPartner, true)).toEqual({ kind: 'PARTNER_PAUSED' });
    expect(asnCellFor(null, unknownPartner, true)).toEqual({ kind: 'NONE' });

    // PORTAL_EXPORTED
    expect(asnCellFor({ status: 'PORTAL_EXPORTED', doc_id: 'd2' }, livePartner, true)).toEqual({ kind: 'RESUME_PORTAL', partnerId: 'p_live', docId: 'd2' });
    expect(asnCellFor({ status: 'PORTAL_EXPORTED', doc_id: 'd2' }, livePartner, false)).toEqual({ kind: 'NONE' });
    expect(asnCellFor({ status: 'PORTAL_EXPORTED' }, setupPartner, true)).toEqual({ kind: 'PARTNER_SETUP' });

    // Terminal or in-progress statuses preserve even if partner is SETUP or PAUSED
    expect(asnCellFor({ status: 'SENDING' }, pausedPartner, true)).toEqual({ kind: 'SENDING' });
    expect(asnCellFor({ status: 'SENT', at: 1700000000000 }, setupPartner, true)).toEqual({ kind: 'SENT', at: 1700000000000 });
    expect(asnCellFor({ status: 'SENT' }, livePartner, true)).toEqual({ kind: 'SENT', at: null });
    expect(asnCellFor({ status: 'FAILED' }, pausedPartner, true)).toEqual({ kind: 'FAILED', giveUp: false });
    expect(asnCellFor({ status: 'GIVE_UP' }, setupPartner, true)).toEqual({ kind: 'FAILED', giveUp: true });
    expect(asnCellFor({ status: 'UNKNOWN_STATUS' }, livePartner, true)).toEqual({ kind: 'NONE' });
  });

  it('asnCellLabel translates all cell kinds using literal t', () => {
    const t = (k: string) => `[${k}]`;
    expect(asnCellLabel({ kind: 'NONE' }, t)).toBe('');
    expect(asnCellLabel({ kind: 'PARTNER_SETUP' }, t)).toBe('[EDI 구축 중]');
    expect(asnCellLabel({ kind: 'PARTNER_PAUSED' }, t)).toBe('[EDI 일시 중지]');
    expect(asnCellLabel({ kind: 'SEND', partnerId: 'p1', docId: null }, t)).toBe('[ASN 보내기]');
    expect(asnCellLabel({ kind: 'RESUME_PORTAL', partnerId: 'p1', docId: null }, t)).toBe('[포털 입력 대기]');
    expect(asnCellLabel({ kind: 'SENDING' }, t)).toBe('[ASN 보내는 중]');
    expect(asnCellLabel({ kind: 'SENT', at: 123 }, t)).toBe('[ASN 전송됨]');
    expect(asnCellLabel({ kind: 'FAILED', giveUp: false }, t)).toBe('[ASN 실패]');
    expect(asnCellLabel({ kind: 'FAILED', giveUp: true }, t)).toBe('[ASN 자동 재시도 중단]');
  });
});
