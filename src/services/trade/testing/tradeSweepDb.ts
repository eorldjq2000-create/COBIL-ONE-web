export interface CollectionGroupOpts {
  failQueryWith?: Error;
}

export function withCollectionGroup(
  t: { db: any },
  opts?: CollectionGroupOpts
): any {
  const db = t.db;

  const origSet = db._setDoc.bind(db);
  db._setDoc = (path: string, data: any, setOpts?: any) => {
    const target: Record<string, any> =
      setOpts?.merge && db._getDoc(path).exists ? (db._getDoc(path).data() || {}) : {};
    const resolveVal = (val: any, prev: any) => {
      if (!val) return val;
      if (val.operand !== undefined || val.type === 'increment') {
        const num =
          typeof val.operand === 'number'
            ? val.operand
            : typeof val.value === 'number'
            ? val.value
            : 0;
        return (typeof prev === 'number' ? prev : 0) + num;
      }
      return val.type === 'serverTimestamp' ? new Date() : val;
    };
    for (const [k, v] of Object.entries(data)) {
      target[k] = resolveVal(v, target[k]);
    }
    db.docs.set(path, target);
  };

  db.collectionGroup = function collectionGroup(targetColId: string) {
    let filters: Array<{ field: string; op: string; val: any }> = [];
    let orderField: string | null = null;
    let limitCount: number | null = null;

    const query = {
      where(field: string, op: string, val: any) {
        if (op !== '==' && op !== '<=') {
          throw new Error(`Unsupported operator ${op} in collectionGroup mock`);
        }
        filters.push({ field, op, val });
        return query;
      },
      orderBy(field: string) {
        orderField = field;
        return query;
      },
      limit(n: number) {
        limitCount = n;
        return query;
      },
      async get() {
        if (opts?.failQueryWith) {
          throw opts.failQueryWith;
        }

        const docsMap: Map<string, any> = db.docs;
        const matched: any[] = [];

        for (const [path, data] of docsMap.entries()) {
          const parts = path.split('/');
          if (parts.length < 2) continue;
          const colName = parts[parts.length - 2];
          if (colName !== targetColId) continue;

          let matches = true;
          for (const f of filters) {
            const docVal = data[f.field];
            if (f.op === '==') {
              if (docVal !== f.val) {
                matches = false;
                break;
              }
            } else if (f.op === '<=') {
              if (typeof docVal !== 'number' || docVal > f.val) {
                matches = false;
                break;
              }
            }
          }
          if (matches) {
            matched.push({ path, data, parts });
          }
        }

        if (orderField) {
          const of = orderField;
          matched.sort((a, b) => {
            const va = a.data[of] ?? 0;
            const vb = b.data[of] ?? 0;
            return va < vb ? -1 : va > vb ? 1 : 0;
          });
        }

        const sliced = limitCount !== null ? matched.slice(0, limitCount) : matched;

        const docs = sliced.map(({ path, data, parts }) => {
          const docId = parts[parts.length - 1];
          const pCol = parts[parts.length - 2];
          const pDoc = parts[parts.length - 3];
          const gCol = parts[parts.length - 4];

          const ref: any = {
            path,
            id: docId,
            parent: {
              id: pCol,
              parent: {
                id: pDoc,
                parent: {
                  id: gCol,
                },
              },
            },
          };

          return {
            id: docId,
            ref,
            data: () => ({ ...data }),
          };
        });

        return {
          docs,
          size: docs.length,
          empty: docs.length === 0,
        };
      },
    };

    return query;
  };

  db.batch = function batch() {
    const toDelete: string[] = [];
    return {
      delete(ref: any) {
        if (ref?.path) {
          toDelete.push(ref.path);
        }
        return this;
      },
      async commit() {
        for (const p of toDelete) {
          db.docs.delete(p);
        }
      },
    };
  };

  return db;
}
