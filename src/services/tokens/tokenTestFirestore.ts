export class MockFieldValue {
  constructor(public readonly type: string, public readonly value?: any) {}
  static serverTimestamp() { return new MockFieldValue('serverTimestamp'); }
  static increment(n: number) { return new MockFieldValue('increment', n); }
  static delete() { return new MockFieldValue('delete'); }
}

function checkUndefined(val: any, path = ''): void {
  if (val === undefined) throw new Error(`Firestore does not accept undefined at ${path || 'root'}`);
  if (val && typeof val === 'object' && !(val instanceof Date) && !(val instanceof MockFieldValue)) {
    if (Array.isArray(val)) {
      val.forEach((item, idx) => checkUndefined(item, `${path}[${idx}]`));
    } else {
      for (const [k, v] of Object.entries(val)) {
        checkUndefined(v, path ? `${path}.${k}` : k);
      }
    }
  }
}

function resolveFieldValue(val: any, currentVal?: any): any {
  if (val instanceof MockFieldValue) {
    if (val.type === 'serverTimestamp') return new Date();
    if (val.type === 'increment') return (typeof currentVal === 'number' ? currentVal : 0) + val.value;
  }
  return val;
}

export class MockDocumentSnapshot {
  constructor(
    public readonly id: string,
    public readonly ref: MockDocumentReference,
    private readonly _data: any,
    public readonly exists: boolean
  ) {}
  data(): any { return this._data ? JSON.parse(JSON.stringify(this._data)) : undefined; }
}

export class MockQuerySnapshot {
  constructor(public readonly docs: MockDocumentSnapshot[]) {}
  get empty() { return this.docs.length === 0; }
  get size() { return this.docs.length; }
}

export class MockQuery {
  constructor(private readonly db: MockFirestore, private readonly colPath: string, private readonly filters: Array<{ field: string; op: string; val: any }> = []) {}
  where(field: string, op: string, val: any): MockQuery {
    return new MockQuery(this.db, this.colPath, [...this.filters, { field, op, val }]);
  }
  limit(n: number): MockQuery {
    return this;
  }
  async get(): Promise<MockQuerySnapshot> {
    const docs = this.db._queryDocs(this.colPath, this.filters);
    return new MockQuerySnapshot(docs);
  }
}

export class MockDocumentReference {
  constructor(public readonly db: MockFirestore, public readonly path: string, public readonly id: string) {}
  collection(sub: string): MockCollectionReference {
    return new MockCollectionReference(this.db, `${this.path}/${sub}`);
  }
  async get(): Promise<MockDocumentSnapshot> { return this.db._getDoc(this.path); }
  async set(data: any, opts?: { merge?: boolean }): Promise<void> { this.db._setDoc(this.path, data, opts); }
  async update(data: any): Promise<void> { this.db._updateDoc(this.path, data); }
}

export class MockCollectionReference {
  constructor(public readonly db: MockFirestore, public readonly path: string) {}
  doc(id?: string): MockDocumentReference {
    const docId = id || `mock_doc_${Math.random().toString(36).substring(2, 9)}`;
    return new MockDocumentReference(this.db, `${this.path}/${docId}`, docId);
  }
  where(field: string, op: string, val: any): MockQuery {
    return new MockQuery(this.db, this.path, [{ field, op, val }]);
  }
  async get(): Promise<MockQuerySnapshot> { return new MockQuery(this.db, this.path).get(); }
}

export class MockTransaction {
  private hasWritten = false;
  constructor(private readonly db: MockFirestore) {}
  async get(refOrQuery: any): Promise<any> {
    if (this.hasWritten) {
      throw new Error('Firestore Transaction: Reads cannot be executed after writes');
    }
    return refOrQuery.get();
  }
  set(ref: MockDocumentReference, data: any, opts?: { merge?: boolean }): this {
    checkUndefined(data);
    this.hasWritten = true;
    this.db._setDoc(ref.path, data, opts);
    return this;
  }
  create(ref: MockDocumentReference, data: any): this {
    checkUndefined(data);
    if (this.db._getDoc(ref.path).exists) {
      const err: any = new Error('Document already exists (ALREADY_EXISTS)');
      err.code = 6;
      throw err;
    }
    return this.set(ref, data);
  }
  update(ref: MockDocumentReference, data: any): this {
    checkUndefined(data);
    this.hasWritten = true;
    this.db._updateDoc(ref.path, data);
    return this;
  }
}

export class MockFirestore {
  private docs = new Map<string, any>();
  private txQueue: Promise<any> = Promise.resolve();
  collection(path: string): MockCollectionReference { return new MockCollectionReference(this, path); }
  doc(path: string): MockDocumentReference {
    const parts = path.split('/');
    return new MockDocumentReference(this, path, parts[parts.length - 1]);
  }
  async runTransaction<T>(updateFn: (t: MockTransaction) => Promise<T>): Promise<T> {
    const run = async () => {
      const t = new MockTransaction(this);
      return updateFn(t);
    };
    const next = this.txQueue.then(run, run);
    this.txQueue = next.catch(() => {});
    return next;
  }
  _getDoc(path: string): MockDocumentSnapshot {
    const id = path.split('/').pop()!;
    const ref = new MockDocumentReference(this, path, id);
    if (!this.docs.has(path)) return new MockDocumentSnapshot(id, ref, undefined, false);
    return new MockDocumentSnapshot(id, ref, this.docs.get(path), true);
  }
  _setDoc(path: string, data: any, opts?: { merge?: boolean }): void {
    checkUndefined(data);
    let target = opts?.merge && this.docs.has(path) ? { ...this.docs.get(path) } : {};
    for (const [k, v] of Object.entries(data)) {
      target[k] = resolveFieldValue(v, target[k]);
    }
    this.docs.set(path, target);
  }
  _updateDoc(path: string, data: any): void {
    checkUndefined(data);
    if (!this.docs.has(path)) throw new Error(`Document not found to update: ${path}`);
    const target = { ...this.docs.get(path) };
    for (const [k, v] of Object.entries(data)) {
      target[k] = resolveFieldValue(v, target[k]);
    }
    this.docs.set(path, target);
  }
  _queryDocs(colPath: string, filters: Array<{ field: string; op: string; val: any }>): MockDocumentSnapshot[] {
    const res: MockDocumentSnapshot[] = [];
    for (const [path, data] of this.docs.entries()) {
      const parts = path.split('/');
      const parentCol = parts.slice(0, -1).join('/');
      if (parentCol === colPath) {
        const id = parts[parts.length - 1];
        let matches = true;
        for (const f of filters) {
          if (f.op === '==' && data[f.field] !== f.val) matches = false;
        }
        if (matches) res.push(new MockDocumentSnapshot(id, new MockDocumentReference(this, path, id), data, true));
      }
    }
    return res;
  }
  dump(): Map<string, any> { return new Map(this.docs); }
}

export function createMockFirestore(): MockFirestore {
  return new MockFirestore();
}
