/**
 * Serial Key and Document References
 */

export function buildSerialKey(itemId: string, serial: string): string {
  return `${itemId}__${serial}`;
}

export function parseSerialKey(key: string): { itemId: string; serial: string } {
  const idx = key.indexOf('__');
  if (idx === -1) {
    return { itemId: '', serial: key };
  }
  return {
    itemId: key.slice(0, idx),
    serial: key.slice(idx + 2),
  };
}

export function getSerialLedgerDocRef(
  db: any,
  company_code: string,
  itemId: string,
  serial: string
) {
  const docId = buildSerialKey(itemId, serial);
  return db
    .collection('Companies')
    .doc(company_code)
    .collection('SerialLedger')
    .doc(docId);
}

export function getLegacySerialDocRef(
  db: any,
  company_code: string,
  listId: string,
  itemId: string,
  serial: string
) {
  return db
    .collection('Companies')
    .doc(company_code)
    .collection('Lists')
    .doc(listId)
    .collection('Items')
    .doc(itemId)
    .collection('Serials')
    .doc(serial);
}
