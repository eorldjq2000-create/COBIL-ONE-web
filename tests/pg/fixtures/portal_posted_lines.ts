import crypto from 'node:crypto';
import type { Client } from 'pg';

// 포털 요약 시험용: POSTED 전표 1건 + 거래처별 전표 줄. 입력 순서대로 줄 id 반환
export async function insertPostedLines(
  client: Client, companyId: string, accountId: string, partyIds: string[]
): Promise<string[]> {
  const jeId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.journal_entry (id, company_id, document_no, posting_date, description, status, idempotency_key)
     VALUES ($1, $2, $3, CURRENT_DATE, 'portal summary fixture', 'POSTED', $4)`,
    [jeId, companyId, `JE-FX-${jeId.slice(0, 8)}`, `idem-je-${jeId}`]
  );
  const ids = partyIds.map(() => crypto.randomUUID());
  for (let i = 0; i < ids.length; i++) {
    await client.query(
      `INSERT INTO app.journal_line (id, company_id, journal_entry_id, line_no, account_id, party_id, base_debit_amount, base_credit_amount)
       VALUES ($1, $2, $3, $4, $5, $6, 1, 0)`,
      [ids[i], companyId, jeId, i + 1, accountId, partyIds[i]]
    );
  }
  return ids;
}
