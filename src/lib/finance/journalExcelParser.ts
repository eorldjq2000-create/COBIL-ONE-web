import { ACCOUNT_CHART, findAccount } from './accountChart';
import { assertBalanced } from '@/validators/journalEntry.schema';

export interface ParsedJournalLine {
  account_code: string;
  account_name?: string;
  debit: number;
  credit: number;
  memo?: string;
}

export interface ParsedJournalEntry {
  date: string;
  voucher_no?: string;
  description: string;
  type: 'MANUAL';
  status: 'DRAFT' | 'POSTED';
  total_amount: number;
  client_name?: string;
  project_name?: string;
  lines: ParsedJournalLine[];
}

export interface ParseJournalOptions {
  knownCodes?: string[] | Set<string> | Map<string, string>;
  defaultStatus?: 'DRAFT' | 'POSTED';
}

export interface ParseJournalResult {
  entries: ParsedJournalEntry[];
  errors: Array<{ row: number; reason: string }>;
}

const ALIASES: Record<string, string[]> = {
  date: ['날짜', '전표일자', '일자', 'date', 'Date', 'entry_date'],
  month: ['월', 'month', 'Month'],
  day: ['일', 'day', 'Day'],
  voucherNo: ['전표번호', '순번', 'no', 'No', 'NO', '번호', '전표no', '전표No', 'voucher_no'],
  description: ['적요', '내용', '적요란', 'description', 'memo', 'Description'],
  accountCode: ['계정코드', '계정과목코드', '과목코드', 'account_code', 'code'],
  accountName: ['계정명', '계정과목', '계정과목명', '과목명', 'account_name'],
  debit: ['차변', '차변금액', '출금', 'debit', 'Debit'],
  credit: ['대변', '대변금액', '입금', 'credit', 'Credit'],
  gubun: ['구분', '전표구분', 'gubun', 'type'],
  amount: ['금액', '전표금액', 'amount'],
  clientName: ['거래처', '거래처명', '거래처코드', 'client_name', 'client'],
  projectName: ['프로젝트', '프로젝트명', 'project_name', 'project'],
};

function toNum(v: unknown): number {
  if (v === undefined || v === null || v === '') return 0;
  const n = Number(String(v).replace(/,/g, '').trim());
  return isNaN(n) ? 0 : Math.round(n);
}

function parseDate(rDate?: string, rMonth?: string, rDay?: string): { date?: string; error?: string } {
  if (rMonth && rDay && !rDate) {
    const ds = `${new Date().getFullYear()}-${String(toNum(rMonth)).padStart(2, '0')}-${String(toNum(rDay)).padStart(2, '0')}`;
    return /^\d{4}-\d{2}-\d{2}$/.test(ds) ? { date: ds } : { error: '월/일 날짜 형식이 올바르지 않습니다.' };
  }
  if (!rDate) return { error: '날짜가 누락되었습니다.' };
  const s = String(rDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { date: s };
  if (/^\d{4}[./]\d{1,2}[./]\d{1,2}$/.test(s)) {
    const p = s.split(/[./]/);
    return { date: `${p[0]}-${p[1].padStart(2, '0')}-${p[2].padStart(2, '0')}` };
  }
  if (/^\d{8}$/.test(s)) return { date: `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` };
  const dt = new Date(s);
  if (!isNaN(dt.getTime())) {
    return { date: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}` };
  }
  return { error: '날짜 형식이 올바르지 않습니다.' };
}

function getFields(row: Record<string, any>): Record<string, any> {
  const res: Record<string, any> = {};
  for (const [f, arr] of Object.entries(ALIASES)) {
    for (const k of Object.keys(row)) {
      if (arr.includes(k.trim())) {
        res[f] = ['debit', 'credit', 'amount'].includes(f) ? toNum(row[k]) : String(row[k] ?? '').trim();
        break;
      }
    }
  }
  return res;
}

function getAcc(code?: string, name?: string, known?: Set<string>): { code: string; name: string } | null {
  const c = code?.trim() || '', n = name?.trim() || '';
  if (c && (!known || known.has(c))) return { code: c, name: n || findAccount(c)?.name || c };
  if (n) {
    const m = ACCOUNT_CHART.find((a) => a.name === n || a.code === n);
    if (m && (!known || known.has(m.code))) return { code: m.code, name: m.name };
  }
  return null;
}

export function parseJournalRows(rows: Array<Record<string, any>>, opts?: ParseJournalOptions): ParseJournalResult {
  const entries: ParsedJournalEntry[] = [], errors: Array<{ row: number; reason: string }> = [];
  if (!rows?.length) return { entries, errors };

  const known = opts?.knownCodes ? new Set(Array.isArray(opts.knownCodes) ? opts.knownCodes : opts.knownCodes instanceof Set ? Array.from(opts.knownCodes) : Array.from(opts.knownCodes.keys())) : undefined;
  const status = opts?.defaultStatus || 'DRAFT';
  let hasVoucher = false;

  const parsedRows = rows.map((r, i) => {
    const idx = i + 1, f = getFields(r);
    const { date, error: dErr } = parseDate(f.date, f.month, f.day);
    if (dErr) { errors.push({ row: idx, reason: dErr }); return { idx, date: '', desc: '', lines: [], err: dErr }; }
    if (f.voucherNo) hasVoucher = true;
    const desc = f.description || '엑셀 일괄 등록', lines: ParsedJournalLine[] = [], gubun = f.gubun || '', amt = f.amount || f.debit || f.credit || 0;

    if (['1', '출금', '현금출금', '2', '입금', '현금입금', '3', '차변', '4', '대변'].includes(gubun)) {
      if (amt <= 0) { errors.push({ row: idx, reason: '금액은 0보다 커야 합니다.' }); return { idx, date: date!, desc, lines: [], err: '금액 오류' }; }
      const acc = getAcc(f.accountCode, f.accountName, known);
      if (!acc) {
        const reason = `알 수 없는 계정: ${f.accountCode || f.accountName || '미지정'}`;
        errors.push({ row: idx, reason }); return { idx, date: date!, desc, lines: [], err: reason };
      }
      if (['1', '출금', '현금출금'].includes(gubun)) {
        lines.push({ account_code: acc.code, account_name: acc.name, debit: amt, credit: 0, memo: desc }, { account_code: '101', account_name: '현금', debit: 0, credit: amt, memo: desc });
      } else if (['2', '입금', '현금입금'].includes(gubun)) {
        lines.push({ account_code: '101', account_name: '현금', debit: amt, credit: 0, memo: desc }, { account_code: acc.code, account_name: acc.name, debit: 0, credit: amt, memo: desc });
      } else if (['3', '차변'].includes(gubun)) {
        lines.push({ account_code: acc.code, account_name: acc.name, debit: amt, credit: 0, memo: desc });
      } else {
        lines.push({ account_code: acc.code, account_name: acc.name, debit: 0, credit: amt, memo: desc });
      }
    } else {
      const d = f.debit || 0, c = f.credit || 0;
      if (!((d > 0 && c === 0) || (c > 0 && d === 0))) {
        const reason = '한 줄은 차변 또는 대변 중 하나만 0보다 커야 합니다.';
        errors.push({ row: idx, reason }); return { idx, date: date!, desc, lines: [], err: reason };
      }
      const acc = getAcc(f.accountCode, f.accountName, known);
      if (!acc) {
        const reason = `알 수 없는 계정: ${f.accountCode || f.accountName || '미지정'}`;
        errors.push({ row: idx, reason }); return { idx, date: date!, desc, lines: [], err: reason };
      }
      lines.push({ account_code: acc.code, account_name: acc.name, debit: d, credit: c, memo: desc });
    }
    return { idx, date: date!, vNo: f.voucherNo, desc, client: f.clientName, project: f.projectName, lines };
  });

  const addEntry = (list: typeof parsedRows, startRow: number) => {
    if (list.some((r) => r.err)) return;
    const lines = list.flatMap((r) => r.lines);
    const sumD = lines.reduce((s, l) => s + l.debit, 0), sumC = lines.reduce((s, l) => s + l.credit, 0);
    if (sumD !== sumC || sumD === 0 || lines.length < 2) {
      errors.push({ row: startRow, reason: `차변(${sumD}원)과 대변(${sumC}원) 합계가 일치하지 않습니다.` });
      return;
    }
    const entry: ParsedJournalEntry = {
      date: list[0].date, voucher_no: list[0].vNo, description: list[0].desc, type: 'MANUAL', status, total_amount: sumD,
      client_name: list.find((r) => r.client)?.client, project_name: list.find((r) => r.project)?.project, lines,
    };
    try { assertBalanced(entry); entries.push(entry); } catch (e: any) { errors.push({ row: startRow, reason: e.message || '차대 불일치' }); }
  };

  if (hasVoucher) {
    const grps = new Map<string, typeof parsedRows>();
    parsedRows.forEach((r) => { const k = `${r.date}_${r.vNo || `ROW_${r.idx}`}`; grps.set(k, [...(grps.get(k) || []), r]); });
    grps.forEach((list) => addEntry(list, list[0].idx));
  } else {
    let cur: typeof parsedRows = [], dSum = 0, cSum = 0;
    parsedRows.forEach((r) => {
      cur.push(r); r.lines.forEach((l) => { dSum += l.debit; cSum += l.credit; });
      if (dSum > 0 && dSum === cSum) { addEntry(cur, cur[0].idx); cur = []; dSum = 0; cSum = 0; }
    });
    if (cur.length > 0 && !cur.some((r) => r.err)) errors.push({ row: cur[0].idx, reason: `차변(${dSum}원)과 대변(${cSum}원) 합계가 일치하지 않습니다.` });
  }
  return { entries, errors };
}
