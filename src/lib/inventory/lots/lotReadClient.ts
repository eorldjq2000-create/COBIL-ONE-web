export async function readClientMovements(
  db: any,
  cc: string,
  clientId: string,
  fromMs: number,
  toEndMs: number
): Promise<{ docs: any[]; truncated: boolean }> {
  const snap = await db
    .collection('Companies')
    .doc(cc)
    .collection('LotMovements')
    .where('client_id', '==', clientId)
    .where('at', '>=', new Date(fromMs))
    .where('at', '<', new Date(toEndMs))
    .orderBy('at', 'desc')
    .limit(501)
    .get();

  const rawDocs = snap?.docs || [];
  const docs = rawDocs.slice(0, 500).map((d: any) => ({ id: d.id, ...d.data() }));
  return {
    docs,
    truncated: rawDocs.length > 500,
  };
}

export async function readLotExpiries(
  db: any,
  cc: string,
  lotIds: string[]
): Promise<Map<string, string | null>> {
  const resultMap = new Map<string, string | null>();
  const uniqueIds = Array.from(
    new Set((lotIds || []).filter((id) => typeof id === 'string' && id.trim().length > 0))
  );

  if (uniqueIds.length === 0) {
    return resultMap;
  }

  const chunkSize = 100;
  const col = db.collection('Companies').doc(cc).collection('InventoryLots');

  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    const refs = chunk.map((id) => col.doc(id));
    const snaps = await db.getAll(...refs);

    for (let j = 0; j < chunk.length; j++) {
      const snap = snaps[j];
      const data = snap?.exists ? snap.data() : null;
      const exp =
        typeof data?.expiration_date === 'string' && data.expiration_date.trim()
          ? data.expiration_date.trim()
          : null;
      resultMap.set(chunk[j], exp);
    }
  }

  return resultMap;
}
