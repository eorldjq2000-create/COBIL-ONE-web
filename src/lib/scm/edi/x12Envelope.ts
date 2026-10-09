export interface EnvelopeControlNumbers {
  isa: number | string;
  gs: number | string;
  st: number | string;
}

export interface BuildEnvelopeOptions {
  senderId: string;
  receiverId: string;
  senderQualifier?: string;
  receiverQualifier?: string;
  usageIndicator?: 'P' | 'T';
  controlNumbers: EnvelopeControlNumbers;
  functionalId?: string;
  txType?: string;
  bodySegments: string[];
  nowMs?: number;
  isaVersion?: string;
  gsVersion?: string;
  delimiters?: {
    element?: string;
    subElement?: string;
    segment?: string;
  };
}

export interface ValidateEnvelopeResult {
  ok: boolean;
  segmentCount?: number;
  error?: {
    code: string;
    message?: string;
  };
}

const KST_OFFSET_MS = 32400000;

export function buildEnvelope(opts: BuildEnvelopeOptions): string {
  const el = opts.delimiters?.element ?? '*';
  const sub = opts.delimiters?.subElement ?? '>';
  const seg = opts.delimiters?.segment ?? '~';
  const term = `${seg}\n`;

  const d = new Date((opts.nowMs ?? 0) + KST_OFFSET_MS);
  const yy = String(d.getUTCFullYear()).slice(2);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  const yyyy = String(d.getUTCFullYear());

  const dateYYMMDD = `${yy}${mm}${dd}`;
  const dateYYYYMMDD = `${yyyy}${mm}${dd}`;
  const timeHHMM = `${hh}${min}`;

  const isaCtrl = String(opts.controlNumbers.isa).padStart(9, '0');
  const gsCtrl = String(opts.controlNumbers.gs);
  const stCtrl = String(opts.controlNumbers.st).padStart(4, '0');

  const senderQ = opts.senderQualifier ?? 'ZZ';
  const receiverQ = opts.receiverQualifier ?? 'ZZ';
  const senderIdPad = opts.senderId.trim().padEnd(15, ' ');
  const receiverIdPad = opts.receiverId.trim().padEnd(15, ' ');
  const usage = opts.usageIndicator ?? 'P';
  const isaVer = opts.isaVersion ?? '00401';
  const gsVer = opts.gsVersion ?? '004010';
  const funcId = opts.functionalId ?? 'SH';
  const txType = opts.txType ?? '856';

  const isa = `ISA${el}00${el}          ${el}00${el}          ${el}${senderQ}${el}${senderIdPad}${el}${receiverQ}${el}${receiverIdPad}${el}${dateYYMMDD}${el}${timeHHMM}${el}U${el}${isaVer}${el}${isaCtrl}${el}0${el}${usage}${el}${sub}${term}`;
  const gs = `GS${el}${funcId}${el}${opts.senderId.trim()}${el}${opts.receiverId.trim()}${el}${dateYYYYMMDD}${el}${timeHHMM}${el}${gsCtrl}${el}X${el}${gsVer}${term}`;
  const st = `ST${el}${txType}${el}${stCtrl}${term}`;

  const body = opts.bodySegments
    .map((s) => (s.endsWith(seg) ? `${s}\n` : `${s}${term}`))
    .join('');

  const txSegmentCount = opts.bodySegments.length + 2;
  const se = `SE${el}${txSegmentCount}${el}${stCtrl}${term}`;
  const ge = `GE${el}1${el}${gsCtrl}${term}`;
  const iea = `IEA${el}1${el}${isaCtrl}${term}`;

  return `${isa}${gs}${st}${body}${se}${ge}${iea}`;
}

export function validateX12Envelope(text: string): ValidateEnvelopeResult {
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (clean.length < 106 || !clean.startsWith('ISA')) {
    return { ok: false, error: { code: 'NOT_X12' } };
  }

  const el = clean.charAt(3);
  let seg = clean.charAt(105);
  if (seg === '\r' || seg === '\n') {
    seg = '\n';
  }

  const rawSegments = seg === '\n' ? clean.split(/\r?\n/) : clean.split(seg);
  const segments = rawSegments.map((s) => s.trim()).filter(Boolean);

  const isaSegs = segments.filter((s) => s.startsWith(`ISA${el}`));
  if (isaSegs.length === 0) return { ok: false, error: { code: 'NOT_X12' } };
  if (isaSegs.length > 1) return { ok: false, error: { code: 'MULTI_ISA_UNSUPPORTED' } };

  const gsSegs = segments.filter((s) => s.startsWith(`GS${el}`));
  if (gsSegs.length === 0) return { ok: false, error: { code: 'NOT_X12' } };
  if (gsSegs.length > 1) return { ok: false, error: { code: 'MULTI_GS_UNSUPPORTED' } };

  const ieaSegs = segments.filter((s) => s.startsWith(`IEA${el}`));
  if (ieaSegs.length !== 1) return { ok: false, error: { code: 'CONTROL_MISMATCH' } };

  const geSegs = segments.filter((s) => s.startsWith(`GE${el}`));
  if (geSegs.length !== 1) return { ok: false, error: { code: 'CONTROL_MISMATCH' } };

  const isaParts = isaSegs[0].split(el);
  const ieaParts = ieaSegs[0].split(el);
  const gsParts = gsSegs[0].split(el);
  const geParts = geSegs[0].split(el);

  if (parseInt(ieaParts[1], 10) !== gsSegs.length) {
    return { ok: false, error: { code: 'CONTROL_MISMATCH' } };
  }
  const isa13Norm = isaParts[13]?.trim();
  const iea02Norm = ieaParts[2]?.trim();
  if (!isa13Norm || !iea02Norm || parseInt(isa13Norm, 10) !== parseInt(iea02Norm, 10)) {
    return { ok: false, error: { code: 'CONTROL_MISMATCH' } };
  }

  if (geParts[2]?.trim() !== gsParts[6]?.trim()) {
    return { ok: false, error: { code: 'CONTROL_MISMATCH' } };
  }

  const seenSt = new Set<string>();
  let stCount = 0;
  let inTx = false;
  let curStCtrl = '';
  let curTxCount = 0;

  for (const s of segments) {
    if (s.startsWith(`ST${el}`)) {
      if (inTx) return { ok: false, error: { code: 'CONTROL_MISMATCH' } };
      inTx = true;
      curTxCount = 1;
      const parts = s.split(el);
      curStCtrl = parts[2]?.trim() || '';
      if (seenSt.has(curStCtrl)) {
        return { ok: false, error: { code: 'DUP_ST_CONTROL' } };
      }
      seenSt.add(curStCtrl);
      stCount++;
    } else if (s.startsWith(`SE${el}`)) {
      if (!inTx) return { ok: false, error: { code: 'CONTROL_MISMATCH' } };
      curTxCount++;
      const parts = s.split(el);
      const seCount = parseInt(parts[1], 10);
      const seCtrl = parts[2]?.trim();
      if (seCtrl !== curStCtrl || seCount !== curTxCount) {
        return { ok: false, error: { code: 'CONTROL_MISMATCH' } };
      }
      inTx = false;
    } else if (inTx) {
      curTxCount++;
    }
  }

  if (inTx || stCount === 0 || parseInt(geParts[1], 10) !== stCount) {
    return { ok: false, error: { code: 'CONTROL_MISMATCH' } };
  }

  return { ok: true, segmentCount: segments.length };
}
