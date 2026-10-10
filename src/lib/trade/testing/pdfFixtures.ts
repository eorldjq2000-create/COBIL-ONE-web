import zlib from 'node:zlib';
import crypto from 'node:crypto';

export interface PdfObject {
  id: number;
  data: string | Buffer;
}

function base1Page(catExtra = ''): PdfObject[] {
  return [
    { id: 1, data: `<< /Type /Catalog /Pages 2 0 R ${catExtra} >>` },
    { id: 2, data: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>' },
    { id: 3, data: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>' },
  ];
}

function generatePages(count: number) {
  const kids: string[] = [];
  const objs: PdfObject[] = [];
  for (let i = 1; i <= count; i++) {
    kids.push(`${2 + i} 0 R`);
    objs.push({ id: 2 + i, data: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>' });
  }
  return { kids, objs };
}

export function buildStandardPdf(objects: PdfObject[], trailerExtra = ''): Buffer {
  let body = '%PDF-1.4\n';
  const offsets: Record<number, number> = {};
  for (const obj of objects) {
    offsets[obj.id] = body.length;
    body += `${obj.id} 0 obj\n${obj.data}\nendobj\n`;
  }
  const maxId = Math.max(...objects.map((o) => o.id));
  const xrefOffset = body.length;
  let xref = `xref\n0 ${maxId + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= maxId; i++) {
    const off = offsets[i] ?? 0;
    xref += `${String(off).padStart(10, '0')} 00000 ${off ? 'n' : 'f'} \n`;
  }
  xref += `trailer\n<< /Size ${maxId + 1} /Root 1 0 R ${trailerExtra} >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(body + xref);
}

export function buildObjStmPdf(reg: PdfObject[], stm: PdfObject[]): Buffer {
  let idxStr = '', bodyStr = '';
  for (const o of stm) {
    idxStr += `${o.id} ${bodyStr.length} `;
    bodyStr += `${o.data} `;
  }
  const comp = zlib.deflateSync(Buffer.from(idxStr + bodyStr));
  const allIds = [...reg.map((o) => o.id), ...stm.map((o) => o.id)];
  const stmId = Math.max(...allIds) + 1;
  const xrefId = stmId + 1;
  const stmHdr = `${stmId} 0 obj\n<< /Type /ObjStm /N ${stm.length} /First ${idxStr.length} /Filter /FlateDecode /Length ${comp.length} >>\nstream\n`;

  let head = '%PDF-1.5\n';
  const offs: Record<number, number> = {};
  for (const o of reg) {
    offs[o.id] = head.length;
    head += `${o.id} 0 obj\n${o.data}\nendobj\n`;
  }
  offs[stmId] = head.length;
  const mid = Buffer.concat([Buffer.from(head + stmHdr), comp, Buffer.from('\nendstream\nendobj\n')]);
  const xrefOff = mid.length;
  offs[xrefId] = xrefOff;

  const size = xrefId + 1;
  const entries = Buffer.alloc(size * 5);
  entries.writeUInt8(255, 4);
  for (const o of reg) {
    entries.writeUInt8(1, o.id * 5);
    entries.writeUIntBE(offs[o.id], o.id * 5 + 1, 3);
  }
  for (let i = 0; i < stm.length; i++) {
    entries.writeUInt8(2, stm[i].id * 5);
    entries.writeUIntBE(stmId, stm[i].id * 5 + 1, 3);
    entries.writeUInt8(i, stm[i].id * 5 + 4);
  }
  entries.writeUInt8(1, stmId * 5);
  entries.writeUIntBE(offs[stmId], stmId * 5 + 1, 3);
  entries.writeUInt8(1, xrefId * 5);
  entries.writeUIntBE(xrefOff, xrefId * 5 + 1, 3);

  const end = Buffer.from(`${xrefId} 0 obj\n<< /Type /XRef /Size ${size} /Root 1 0 R /W [1 3 1] /Length ${entries.length} >>\nstream\n`);
  return Buffer.concat([mid, end, entries, Buffer.from(`\nendstream\nendobj\nstartxref\n${xrefOff}\n%%EOF`)]);
}

export function create1PagePdf(): Uint8Array {
  return new Uint8Array(buildStandardPdf(base1Page()));
}

export function create100PagePdf(): Uint8Array {
  const { kids, objs } = generatePages(100);
  const reg = [{ id: 1, data: '<< /Type /Catalog /Pages 2 0 R >>' }, { id: 2, data: `<< /Type /Pages /Kids [${kids.join(' ')}] /Count 100 >>` }, ...objs];
  return new Uint8Array(buildStandardPdf(reg));
}

export function create101PageObjStmPdf(): Uint8Array {
  const { kids, objs } = generatePages(101);
  const reg = [{ id: 1, data: '<< /Type /Catalog /Pages 2 0 R >>' }, { id: 2, data: `<< /Type /Pages /Kids [${kids.join(' ')}] /Count 101 >>` }];
  return new Uint8Array(buildObjStmPdf(reg, objs));
}

export function createEscapedOpenActionPdf(): Uint8Array {
  return new Uint8Array(buildStandardPdf(base1Page('/OpenAction << /S /J#61vaScript /JS (app.alert(1)) >>')));
}

export function createObjStmJsPdf(): Uint8Array {
  return new Uint8Array(buildObjStmPdf([
    { id: 1, data: '<< /Type /Catalog /Pages 2 0 R /Names << /JavaScript 4 0 R >> >>' },
    { id: 2, data: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>' },
    { id: 3, data: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>' },
  ], [{ id: 4, data: '<< /Names [(s1) << /S /JavaScript /JS (app.alert(1)) >>] >>' }]));
}

export function createIncrementalAttachmentPdf(): Uint8Array {
  const base = buildStandardPdf(base1Page());
  const prevXref = base.lastIndexOf(Buffer.from('startxref\n')) + 10;
  const prevOff = parseInt(base.subarray(prevXref, base.indexOf(Buffer.from('\n%%EOF'), prevXref)).toString(), 10);
  const baseLen = base.length;
  const o4 = '4 0 obj\n<< /Names [(att.txt) 5 0 R] >>\nendobj\n';
  const o5 = '5 0 obj\n<< /Type /Filespec /F (att.txt) /EF << /F 6 0 R >> >>\nendobj\n';
  const o6 = '6 0 obj\n<< /Length 5 >>\nstream\nhello\nendstream\nendobj\n';
  const o1 = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles 4 0 R >> >>\nendobj\n';
  const off4 = baseLen, off5 = off4 + o4.length, off6 = off5 + o5.length, off1 = off6 + o6.length;
  const offXref = off1 + o1.length;
  const pad = (n: number) => String(n).padStart(10, '0');
  const incXref = `xref\n1 1\n${pad(off1)} 00000 n \n4 3\n${pad(off4)} 00000 n \n${pad(off5)} 00000 n \n${pad(off6)} 00000 n \ntrailer\n<< /Size 7 /Root 1 0 R /Prev ${prevOff} >>\nstartxref\n${offXref}\n%%EOF`;
  return new Uint8Array(Buffer.concat([base, Buffer.from(o4 + o5 + o6 + o1 + incXref)]));
}

export function createDestOnlyOpenActionPdf(): Uint8Array {
  return new Uint8Array(buildStandardPdf(base1Page('/OpenAction [3 0 R /Fit]')));
}

export function createTruncatedPdf(): Uint8Array {
  return create1PagePdf().subarray(0, -20);
}

export function createCorruptedXrefPdf(): Uint8Array {
  const str = Buffer.from(create1PagePdf()).toString().replace(/xref[\s\S]*startxref/, 'xref\ngarbage\nstartxref');
  return new Uint8Array(Buffer.from(str));
}

export function createOwnerEncryptedPdf(): Uint8Array {
  function rc4(k: Uint8Array, d: Uint8Array): Buffer {
    const s = Array.from({ length: 256 }, (_, i) => i);
    let j = 0;
    for (let i = 0; i < 256; i++) {
      j = (j + s[i] + k[i % k.length]) % 256;
      [s[i], s[j]] = [s[j], s[i]];
    }
    let i = 0; j = 0;
    return Buffer.from(d.map((byte) => {
      i = (i + 1) % 256; j = (j + s[i]) % 256;
      [s[i], s[j]] = [s[j], s[i]];
      return byte ^ s[(s[i] + s[j]) % 256];
    }));
  }
  const pad = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex');
  const id = Buffer.alloc(16, 0x12), O = Buffer.alloc(32, 0x34), P = Buffer.alloc(4);
  P.writeInt32LE(-4, 0);
  const key = crypto.createHash('md5').update(Buffer.concat([pad, O, P, id])).digest().subarray(0, 5);
  const U = rc4(key, pad);

  return new Uint8Array(buildStandardPdf([
    { id: 1, data: '<< /Type /Catalog /Pages 2 0 R >>' },
    { id: 2, data: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>' },
    { id: 3, data: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>' },
    { id: 4, data: `<< /Filter /Standard /V 1 /R 2 /O <${O.toString('hex')}> /U <${U.toString('hex')}> /P -4 >>` },
  ], `/Encrypt 4 0 R /ID [<${id.toString('hex')}> <${id.toString('hex')}>]`));
}

export function create1x1Png(): Uint8Array {
  return new Uint8Array(Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082', 'hex'));
}

export function createPngDimensions(width: number, height: number): Uint8Array {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  Buffer.from('IHDR').copy(buf, 12);
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8;
  return new Uint8Array(buf);
}

export function createJpegDimensions(width: number, height: number): Uint8Array {
  const b = Buffer.from('ffd8ffe000104a46494600010100000100010000ffc00011080000000003011100021101031101ffd9', 'hex');
  b.writeUInt16BE(height, 25);
  b.writeUInt16BE(width, 27);
  return new Uint8Array(b);
}

export function createDisguisedPngPdf(): Uint8Array {
  return new Uint8Array(Buffer.concat([create1x1Png(), Buffer.from('%PDF-1.4\nFAKE')]));
}
