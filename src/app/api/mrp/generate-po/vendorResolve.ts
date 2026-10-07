export interface ResolvedVendor {
  vendorId: string;
  vendorName: string;
}

export async function resolveVendors(
  db: any,
  cc: string,
  materials: any[]
): Promise<Map<number, ResolvedVendor | null>> {
  const resultMap = new Map<number, ResolvedVendor | null>();
  const idCache = new Map<string, ResolvedVendor | null>();
  const nameCache = new Map<string, ResolvedVendor | null>();

  const clientsCol = db.collection('Companies').doc(cc).collection('Clients');

  for (let i = 0; i < materials.length; i++) {
    const m = materials[i];
    const rawId = m?.preferredVendorId ?? m?.vendor_id ?? m?.vendorId;
    const vendorId = rawId != null ? String(rawId).trim() : '';

    const rawName = m?.preferredVendorName ?? m?.vendor_name ?? m?.vendorName;
    const vendorName = rawName != null ? String(rawName).trim() : '';

    if (vendorId !== '') {
      if (idCache.has(vendorId)) {
        resultMap.set(i, idCache.get(vendorId) ?? null);
      } else {
        const snap = await clientsCol.doc(vendorId).get();
        if (snap?.exists) {
          const data = (typeof snap.data === 'function' ? snap.data() : snap.data) || {};
          const resolvedName = String(data.name ?? data.client_name ?? (vendorName || vendorId)).trim();
          const resolved: ResolvedVendor = { vendorId, vendorName: resolvedName };
          idCache.set(vendorId, resolved);
          resultMap.set(i, resolved);
        } else {
          idCache.set(vendorId, null);
          resultMap.set(i, null);
        }
      }
    } else if (vendorName !== '' && vendorName !== '미지정') {
      if (nameCache.has(vendorName)) {
        resultMap.set(i, nameCache.get(vendorName) ?? null);
      } else {
        const qSnap = await clientsCol.where('name', '==', vendorName).limit(1).get();
        const docs = qSnap?.docs || [];
        if (docs.length > 0) {
          const doc = docs[0];
          const data = (typeof doc.data === 'function' ? doc.data() : doc.data) || {};
          const docId = String(doc.id || '').trim();
          const resolvedName = String(data.name ?? data.client_name ?? vendorName).trim();
          const resolved: ResolvedVendor = { vendorId: docId, vendorName: resolvedName };
          nameCache.set(vendorName, resolved);
          resultMap.set(i, resolved);
        } else {
          nameCache.set(vendorName, null);
          resultMap.set(i, null);
        }
      }
    } else {
      resultMap.set(i, null);
    }
  }

  return resultMap;
}
