// BigInt serialization and database parsing helpers

export function serializeBigInt<T>(value: T): any {
  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') {
    return value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(-Number.MAX_SAFE_INTEGER)
      ? Number(value)
      : value.toString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => serializeBigInt(item));
  }
  if (typeof value === 'object') {
    const res: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      res[k] = serializeBigInt(v);
    }
    return res;
  }
  return value;
}

export function parseBigIntAmount(val: unknown): bigint {
  if (val === null || val === undefined) return BigInt(0);
  if (typeof val === 'bigint') return val;
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return BigInt(0);
    return BigInt(Math.floor(val));
  }
  if (typeof val === 'string') {
    const cleaned = val.replace(/,/g, '').trim();
    if (!cleaned) return BigInt(0);
    return BigInt(cleaned);
  }
  return BigInt(0);
}
