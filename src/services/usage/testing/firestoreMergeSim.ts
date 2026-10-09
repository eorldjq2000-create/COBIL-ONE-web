export interface SimDocumentSnapshot {
  id: string;
  ref: SimDocumentReference;
  exists: boolean;
  data(): Record<string, any> | undefined;
}

function isIncrement(val: any): boolean {
  if (!val || typeof val !== 'object') return false;
  return (
    val.operand !== undefined ||
    val.type === 'increment' ||
    val.constructor?.name === 'NumericIncrementTransform'
  );
}

function getIncrementValue(val: any): number {
  if (typeof val.operand === 'number') return val.operand;
  if (typeof val.value === 'number') return val.value;
  return 0;
}

function isPlainObject(val: any): val is Record<string, any> {
  if (!val || typeof val !== 'object') return false;
  if (Array.isArray(val) || val instanceof Date) return false;
  if (isIncrement(val)) return false;
  if (val.type === 'serverTimestamp' || val.constructor?.name === 'ServerTimestampTransform') {
    return false;
  }
  return true;
}

function resolveLeaf(val: any, prev: any): any {
  if (isIncrement(val)) {
    const prevNum = typeof prev === 'number' ? prev : 0;
    return prevNum + getIncrementValue(val);
  }
  if (val?.type === 'serverTimestamp' || val?.constructor?.name === 'ServerTimestampTransform') {
    return new Date();
  }
  return val;
}

function deepMergeLiteral(dest: Record<string, any>, src: Record<string, any>): void {
  for (const [k, v] of Object.entries(src)) {
    if (isPlainObject(v)) {
      if (!isPlainObject(dest[k])) {
        dest[k] = {};
      }
      deepMergeLiteral(dest[k], v);
    } else {
      dest[k] = resolveLeaf(v, dest[k]);
    }
  }
}

export class SimDocumentReference {
  constructor(
    public readonly sim: FirestoreMergeSim,
    public readonly path: string,
    public readonly id: string
  ) {}

  collection(sub: string): SimCollectionReference {
    return new SimCollectionReference(this.sim, `${this.path}/${sub}`);
  }

  async get(): Promise<SimDocumentSnapshot> {
    return this.sim.get(this);
  }

  async set(data: any, opts?: { merge?: boolean }): Promise<void> {
    this.sim.set(this, data, opts);
  }

  async update(data: any): Promise<void> {
    this.sim.update(this, data);
  }
}

export class SimCollectionReference {
  constructor(public readonly sim: FirestoreMergeSim, public readonly path: string) {}

  doc(id?: string): SimDocumentReference {
    const docId = id || `sim_doc_${Math.random().toString(36).substring(2, 9)}`;
    return new SimDocumentReference(this.sim, `${this.path}/${docId}`, docId);
  }
}

export class SimTransaction {
  private hasWritten = false;
  constructor(public readonly sim: FirestoreMergeSim) {}

  async get(ref: any): Promise<SimDocumentSnapshot> {
    if (this.hasWritten) {
      throw new Error('Firestore Transaction: Reads cannot be executed after writes');
    }
    return this.sim.get(ref);
  }

  set(ref: any, data: any, opts?: { merge?: boolean }): this {
    this.hasWritten = true;
    this.sim.set(ref, data, opts);
    return this;
  }

  update(ref: any, data: any): this {
    this.hasWritten = true;
    this.sim.update(ref, data);
    return this;
  }
}

export class FirestoreMergeSim {
  private docs = new Map<string, Record<string, any>>();

  private toPath(refOrPath: any): string {
    return typeof refOrPath === 'string' ? refOrPath : refOrPath.path || String(refOrPath);
  }

  collection(path: string): SimCollectionReference {
    return new SimCollectionReference(this, path);
  }

  doc(path: string): SimDocumentReference {
    const parts = path.split('/');
    return new SimDocumentReference(this, path, parts[parts.length - 1]);
  }

  set(refOrPath: any, data: any, opts?: { merge?: boolean }): void {
    const path = this.toPath(refOrPath);
    const target: Record<string, any> =
      opts?.merge && this.docs.has(path) ? JSON.parse(JSON.stringify(this.docs.get(path)!)) : {};
    deepMergeLiteral(target, data);
    this.docs.set(path, target);
  }

  update(refOrPath: any, data: any): void {
    const path = this.toPath(refOrPath);
    if (!this.docs.has(path)) {
      throw new Error(`Document not found to update: ${path}`);
    }
    const target = JSON.parse(JSON.stringify(this.docs.get(path)!));
    for (const [k, v] of Object.entries(data)) {
      if (k.includes('.')) {
        const segments = k.split('.');
        let curr = target;
        for (const seg of segments.slice(0, -1)) {
          if (!isPlainObject(curr[seg])) curr[seg] = {};
          curr = curr[seg];
        }
        const last = segments[segments.length - 1];
        if (isPlainObject(v)) {
          if (!isPlainObject(curr[last])) curr[last] = {};
          deepMergeLiteral(curr[last] as Record<string, any>, v);
        } else {
          curr[last] = resolveLeaf(v, curr[last]);
        }
      } else if (isPlainObject(v)) {
        if (!isPlainObject(target[k])) target[k] = {};
        deepMergeLiteral(target[k] as Record<string, any>, v);
      } else {
        target[k] = resolveLeaf(v, target[k]);
      }
    }
    this.docs.set(path, target);
  }

  get(refOrPath: any): SimDocumentSnapshot {
    const path = this.toPath(refOrPath);
    const id = path.split('/').pop() || '';
    const ref = typeof refOrPath === 'string' ? this.doc(path) : refOrPath;
    const raw = this.docs.get(path);
    if (!raw) {
      return { id, ref, exists: false, data: () => undefined };
    }
    return {
      id,
      ref,
      exists: true,
      data: () => JSON.parse(JSON.stringify(raw)),
    };
  }

  async runTransaction<T>(updateFn: (t: SimTransaction) => Promise<T>): Promise<T> {
    const t = new SimTransaction(this);
    return updateFn(t);
  }
}

export function createFirestoreSim(): FirestoreMergeSim {
  return new FirestoreMergeSim();
}
