function toCmp(v: unknown): any {
  if (v instanceof Date) return v.getTime();
  if (v && typeof (v as any).toMillis === 'function') return (v as any).toMillis();
  return v;
}

export function createLotReadDb(seed: Record<string, Record<string, any>>) {
  let readOps = 0;
  function makeDoc(docPath: string) {
    const id = docPath.split('/').pop()!;
    return {
      id, path: docPath,
      get: async () => {
        readOps++;
        const data = seed[docPath];
        return { id, exists: Boolean(data), ref: { path: docPath, id }, data: () => (data ? { ...data } : undefined) };
      },
      collection: (colName: string) => makeQuery(`${docPath}/${colName}`),
    };
  }
  function makeQuery(colPath: string, wheres: Array<[string, string, any]> = [], order?: { f: any; dir: string }, cursor?: string, lim?: number) {
    const self: any = {
      doc: (docId: string) => makeDoc(`${colPath}/${docId}`),
      where: (f: string, op: string, v: any) => {
        if (op !== '==' && op !== '>=' && op !== '<') throw new Error('TESTDB_OP_UNSUPPORTED');
        return makeQuery(colPath, [...wheres, [f, op, v]], order, cursor, lim);
      },
      orderBy: (f: any, dir: string = 'asc') => makeQuery(colPath, wheres, { f, dir }, cursor, lim),
      startAfter: (id: any) => makeQuery(colPath, wheres, order, typeof id === 'object' && id?.id ? id.id : String(id), lim),
      limit: (n: number) => makeQuery(colPath, wheres, order, cursor, n),
      get: async () => {
        readOps++;
        const prefix = `${colPath}/`;
        let list = Object.keys(seed)
          .filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes('/'))
          .map((p) => ({ id: p.slice(prefix.length), path: p, data: seed[p] }));
        for (const [f, op, v] of wheres) {
          const cv = toCmp(v);
          list = list.filter((d) => {
            const dv = toCmp(d.data?.[f]);
            return op === '==' ? dv === cv : op === '>=' ? dv >= cv : dv < cv;
          });
        }
        list.sort((a, b) => {
          if (order && typeof order.f === 'string') {
            const va = toCmp(a.data?.[order.f]);
            const vb = toCmp(b.data?.[order.f]);
            if (va !== vb) return order.dir === 'desc' ? (va < vb ? 1 : -1) : (va > vb ? 1 : -1);
          }
          return order?.dir === 'desc' ? b.id.localeCompare(a.id) : a.id.localeCompare(b.id);
        });
        if (cursor) {
          const idx = list.findIndex((d) => d.id === cursor);
          if (idx >= 0) list = list.slice(idx + 1);
        }
        if (typeof lim === 'number') list = list.slice(0, lim);
        const docs = list.map((d) => ({
          id: d.id, exists: true, ref: { path: d.path, id: d.id }, data: () => ({ ...d.data }),
        }));
        return { docs, size: docs.length, empty: docs.length === 0 };
      },
    };
    return self;
  }
  return {
    db: {
      collection: (colName: string) => makeQuery(colName),
      getAll: async (...refs: any[]) => {
        readOps++;
        return refs.map((r) => {
          const p = typeof r === 'string' ? r : r.path;
          const id = typeof r === 'string' ? r.split('/').pop()! : r.id;
          const data = seed[p];
          return { id, exists: Boolean(data), ref: { path: p, id }, data: () => (data ? { ...data } : undefined) };
        });
      },
    },
    reads: () => readOps,
  };
}
