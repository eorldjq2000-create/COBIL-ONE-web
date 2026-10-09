import { describe, it, expect, vi } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { uploadInbound850 } from './inboundService';
import { EdiServiceError } from './partnerService';

function make850(o: any = {}): string {
  const el = o.el ?? '*';
  const seg = o.seg ?? '~\n';
  const sPad = (o.sender ?? 'SENDER').padEnd(15, ' ');
  const rPad = (o.receiver ?? 'RECEIVER').padEnd(15, ' ');
  let s = `ISA${el}00${el}          ${el}00${el}          ${el}ZZ${el}${sPad}${el}ZZ${el}${rPad}${el}261010${el}1200${el}U${el}00401${el}000000001${el}0${el}P${el}>${seg}` +
    `GS${el}PO${el}${sPad.trim()}${el}${rPad.trim()}${el}20261010${el}1200${el}1${el}X${el}004010${seg}`;
  const count = o.stCount ?? 1;
  for (let i = 1; i <= count; i++) {
    const stCtrl = String(i).padStart(4, '0');
    const poNum = o.po !== undefined ? o.po : `PO-2026-${i}`;
    const body: string[] = [`BEG${el}00${el}NE${el}${poNum}${el}${el}20261010`];
    body.push(`DTM${el}002${el}20261020`);
    body.push(`N1${el}ST${el}한국상사${el}92${el}12345`);
    const lines = o.lines ?? [{ no: 1, qty: '10', price: '12', sku: 'SKU-01' }];
    lines.forEach((l: any) => body.push(`PO1${el}${l.no}${el}${l.qty}${el}EA${el}${l.price}${el}BP${el}SKU${el}${l.sku}`));
    s += `ST${el}850${el}${stCtrl}${seg}` + body.join(seg) + seg + `SE${el}${body.length + 2}${el}${stCtrl}${seg}`;
  }
  s += `GE${el}${count}${el}1${seg}IEA${el}1${el}000000001${seg}`;
  return s;
}

function buildMockDb(store: {
  partner?: any;
  item_map?: any[];
  items?: any[];
  documents?: Record<string, any>;
  payloads?: Record<string, any>;
}) {
  const docs = store.documents || {};
  const payloads = store.payloads || {};
  let totalWrites = 0;

  return {
    getWritesCount: () => totalWrites,
    storeDocs: docs,
    storePayloads: payloads,
    collectionGroup: vi.fn(() => ({
      where: vi.fn(() => ({
        get: vi.fn(async () => ({
          docs: (store.items || []).map((it) => ({
            id: it.id,
            ref: { path: `Companies/COMP_A/Lists/l1/Items/${it.id}` },
            data: () => it,
          })),
        })),
      })),
    })),
    collection: vi.fn((ccName: string) => ({
      doc: vi.fn((cId: string) => ({
        collection: vi.fn((subName: string) => ({
          doc: vi.fn((subId: string) => ({
            id: subId,
            collection: vi.fn(() => ({
              doc: vi.fn(() => ({
                id: 'raw',
                get: vi.fn(async () => ({ exists: Boolean(payloads[subId]), data: () => payloads[subId] })),
              })),
              limit: vi.fn(() => ({
                get: vi.fn(async () => ({
                  docs: (store.item_map || []).map((im) => ({ id: im.partner_sku, data: () => im })),
                })),
              })),
            })),
            get: vi.fn(async () => {
              if (subName === 'EdiPartners') {
                return { exists: Boolean(store.partner), data: () => store.partner };
              }
              const d = docs[subId];
              return { exists: Boolean(d), data: () => d };
            }),
          })),
        })),
      })),
    })),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      const realTx = {
        get: vi.fn(async (target: any) => target.get()),
        set: vi.fn((ref: any, data: any) => {
          totalWrites++;
          if (ref.id === 'raw') payloads[ref.path || 'raw'] = data;
          else docs[ref.id] = data;
        }),
        update: vi.fn((ref: any, data: any) => {
          totalWrites++;
          docs[ref.id] = { ...docs[ref.id], ...data };
        }),
      };
      const strictTx = createStrictTx(realTx);
      const res = await cb(strictTx);
      return res;
    }),
  };
}

const actor = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'HQ' } };
const partner = {
  id: 'p1', client_id: 'cli_1', status: 'LIVE', sender_id: 'RECEIVER', receiver_id: 'SENDER',
  default_branch_uid: 'HQ', archived_at: null, mapping: {},
};

describe('inboundService with strictTx (§8-1, §8-9)', () => {
  it('정상 업로드 → DRAFTED, 원문 하위 문서 및 raw_expires_at 저장', async () => {
    const db = buildMockDb({
      partner,
      item_map: [{ partner_sku: 'SKU-01', item_id: 'it1', active: true }],
      items: [{ id: 'it1' }],
    });
    const buf = Buffer.from(make850());
    const res = await uploadInbound850(db, actor, { partnerId: 'p1', buffer: buf, nowMs: 1000, retentionDays: 10 });
    expect(res.status).toBe(201);
    expect(res.documents[0].status).toBe('DRAFTED');
    expect(res.documents[0].unmapped_count).toBe(0);
    const saved = db.storeDocs[res.documents[0].doc_id];
    expect(saved.raw_expires_at).toBe(1000 + 10 * 86400000);
    expect(db.storePayloads['raw']).toBeDefined();
  });

  it('미연결 줄 있으면 unmapped_count 및 PARSED 상태', async () => {
    const db = buildMockDb({ partner, item_map: [], items: [] });
    const buf = Buffer.from(make850());
    const res = await uploadInbound850(db, actor, { partnerId: 'p1', buffer: buf, nowMs: 1000 });
    expect(res.documents[0].status).toBe('PARSED');
    expect(res.documents[0].unmapped_count).toBe(1);
  });

  it('§8-9 같은 파일 두 번 → 문서 1건, 두 번째 쓰기 0 및 duplicate:true', async () => {
    const db = buildMockDb({ partner, item_map: [{ partner_sku: 'SKU-01', item_id: 'it1', active: true }], items: [{ id: 'it1' }] });
    const buf = Buffer.from(make850());
    await uploadInbound850(db, actor, { partnerId: 'p1', buffer: buf, nowMs: 1000 });
    const writesBefore = db.getWritesCount();
    const res2 = await uploadInbound850(db, actor, { partnerId: 'p1', buffer: buf, nowMs: 2000 });
    expect(db.getWritesCount()).toBe(writesBefore);
    expect(res2.documents[0].duplicate).toBe(true);
  });

  it('같은 발주번호 다른 내용 → 409 PO_RESENT_DIFFERENT 및 resent_variants 1건', async () => {
    const db = buildMockDb({ partner, item_map: [{ partner_sku: 'SKU-01', item_id: 'it1', active: true }], items: [{ id: 'it1' }] });
    const buf1 = Buffer.from(make850({ po: 'SAME-PO', lines: [{ no: 1, qty: '10', price: '12', sku: 'SKU-01' }] }));
    const buf2 = Buffer.from(make850({ po: 'SAME-PO', lines: [{ no: 1, qty: '20', price: '15', sku: 'SKU-01' }] }));
    await uploadInbound850(db, actor, { partnerId: 'p1', buffer: buf1, nowMs: 1000 });
    await expect(uploadInbound850(db, actor, { partnerId: 'p1', buffer: buf2, nowMs: 2000 })).rejects.toThrowError(EdiServiceError);
    const doc = Object.values(db.storeDocs)[0];
    expect(doc.resent_variants.length).toBe(1);
  });

  it('ST 3개 파일 → 문서 3건 생성', async () => {
    const db = buildMockDb({ partner, item_map: [{ partner_sku: 'SKU-01', item_id: 'it1', active: true }], items: [{ id: 'it1' }] });
    const buf = Buffer.from(make850({ stCount: 3 }));
    const res = await uploadInbound850(db, actor, { partnerId: 'p1', buffer: buf, nowMs: 1000 });
    expect(res.documents.length).toBe(3);
  });

  it('수신자/발신자 불일치 → 409 및 문서 쓰기 0', async () => {
    const db = buildMockDb({ partner });
    const buf = Buffer.from(make850({ receiver: 'WRONG' }));
    await expect(uploadInbound850(db, actor, { partnerId: 'p1', buffer: buf, nowMs: 1000 })).rejects.toThrowError(EdiServiceError);
    expect(db.getWritesCount()).toBe(0);
  });

  it('X12 아님, 0바이트, 초과 바이트, UTF-8 아님 → 400 및 문서 쓰기 0', async () => {
    const db = buildMockDb({ partner });
    await expect(uploadInbound850(db, actor, { partnerId: 'p1', buffer: Buffer.alloc(0), nowMs: 1000 })).rejects.toThrow();
    await expect(uploadInbound850(db, actor, { partnerId: 'p1', buffer: Buffer.alloc(819201), nowMs: 1000 })).rejects.toThrow();
    await expect(uploadInbound850(db, actor, { partnerId: 'p1', buffer: Buffer.from('NOT X12 AT ALL'), nowMs: 1000 })).rejects.toThrow();
    await expect(uploadInbound850(db, actor, { partnerId: 'p1', buffer: Buffer.from([0xff, 0xfe]), nowMs: 1000 })).rejects.toThrow();
    expect(db.getWritesCount()).toBe(0);
  });

  it('해석 실패 → 422, IN850ERR_ 문서 생성 및 원문 보관', async () => {
    const db = buildMockDb({ partner });
    const buf = Buffer.from(make850({ lines: [{ no: 1, qty: '10', price: '12.5', sku: 'SKU-01' }] }));
    await expect(uploadInbound850(db, actor, { partnerId: 'p1', buffer: buf, nowMs: 1000 })).rejects.toThrowError(EdiServiceError);
    const errDoc = Object.keys(db.storeDocs).find((k) => k.startsWith('IN850ERR_'));
    expect(errDoc).toBeDefined();
    expect(db.storeDocs[errDoc!].status).toBe('PARSE_FAILED');
  });
});
