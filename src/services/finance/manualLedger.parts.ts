import crypto from 'crypto';

export class ManualLedgerError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'ManualLedgerError';
    this.status = status;
    this.code = code;
  }
}

export function canonicalHash(obj: Record<string, unknown>): string {
  const keys = Object.keys(obj).sort();
  const canonical = '{' + keys.map(k => `${JSON.stringify(k)}:${JSON.stringify(obj[k])}`).join(',') + '}';
  return crypto.createHash('sha256').update(canonical).digest('hex');
}
