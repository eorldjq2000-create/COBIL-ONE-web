export class StrictTransaction {
  private hasWritten = false;
  private writes: Array<{ type: string; ref: any; data?: any }> = [];
  public tx: any;

  constructor(underlyingTx?: any) {
    this.tx = underlyingTx || {};
  }

  private assertCanRead() {
    if (this.hasWritten) {
      throw new Error('reads before writes');
    }
  }

  private markWrite(type: string, ref: any, data?: any) {
    this.hasWritten = true;
    this.writes.push({ type, ref, data });
  }

  async get(refOrQuery: any) {
    this.assertCanRead();
    if (this.tx.get) return this.tx.get(refOrQuery);
    return { exists: false, data: () => ({}) };
  }

  async getAll(...refs: any[]) {
    this.assertCanRead();
    if (this.tx.getAll) return this.tx.getAll(...refs);
    return [];
  }

  set(ref: any, data: any, options?: any) {
    this.markWrite('set', ref, data);
    if (this.tx.set) this.tx.set(ref, data, options);
    return this;
  }

  update(ref: any, dataOrField: any, ...moreFields: any[]) {
    this.markWrite('update', ref, dataOrField);
    if (this.tx.update) this.tx.update(ref, dataOrField, ...moreFields);
    return this;
  }

  delete(ref: any) {
    this.markWrite('delete', ref);
    if (this.tx.delete) this.tx.delete(ref);
    return this;
  }

  create(ref: any, data: any) {
    this.markWrite('create', ref, data);
    if (this.tx.create) this.tx.create(ref, data);
    return this;
  }

  getWrites() {
    return this.writes;
  }

  getHasWritten() {
    return this.hasWritten;
  }
}

export function createStrictTx(underlyingTx?: any): any {
  return new StrictTransaction(underlyingTx);
}
