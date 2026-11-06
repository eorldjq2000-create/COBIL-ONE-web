import { PoolClient, Client } from 'pg';

export type DocumentType =
  | 'SO'
  | 'SHP'
  | 'MOV'
  | 'RCV'
  | 'JRN'
  | 'LH'
  | 'DC'
  | 'EXP'
  | 'DJ';

export async function nextDocumentNo(
  client: PoolClient | Client,
  type: DocumentType,
  taxUnitId: string | null,
  docDate: string
): Promise<string> {
  const res = await client.query<{ doc_no: string }>(
    'SELECT app.next_document_no($1, $2, $3::date) AS doc_no',
    [type, taxUnitId, docDate]
  );
  return res.rows[0].doc_no;
}
