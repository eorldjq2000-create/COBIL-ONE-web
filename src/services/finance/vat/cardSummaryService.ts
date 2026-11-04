import { getQuarterDateRange, isDateInQuarterKst } from '@/lib/finance/vat/vatQuarterHelper';

export interface CardOrgSummary {
  organization: string;
  txCount: number;
  supply: number;
  vat: number;
  total: number;
  docId: string;
}

export interface SummarizeCardDeps {
  db: any;
  company_code: string;
  quarter: string;
}

export async function summarizeCardPurchases(deps: SummarizeCardDeps): Promise<{
  quarter: string;
  cardSummaries: CardOrgSummary[];
  totalInsertedOrUpdated: number;
}> {
  const { quarter } = deps;
  const range = getQuarterDateRange(quarter);

  const txSnap = await deps.db
    .collection(`Companies/${deps.company_code}/CardTransactions`)
    .get();

  const orgMap = new Map<string, { txCount: number; supply: number; vat: number; total: number }>();

  for (const doc of txSnap.docs) {
    const data = doc.data();
    if (!data) continue;

    // Filter cancellations & non-deductible expenses
    if (data.cancel_status === 'CANCELLED') continue;
    if (data.deductibleStatus === 'NON_DEDUCTIBLE') continue;

    const dateStr = data.approved_at || data.date || data.resUsedDate;
    if (!dateStr || !isDateInQuarterKst(dateStr, quarter)) continue;

    const org = String(data.organization || data.resCardCompany || 'DEFAULT').trim();
    const rawAmt = Number(data.amount || data.resUsedAmount || 0);
    const cancelAmt = Number(data.cancel_amount || 0);
    const netAmt = Math.max(0, rawAmt - cancelAmt);

    const supply = typeof data.supply_value === 'number'
      ? data.supply_value
      : Math.round(netAmt / 1.1);
    const vat = typeof data.tax_value === 'number'
      ? data.tax_value
      : netAmt - supply;

    const existing = orgMap.get(org) || { txCount: 0, supply: 0, vat: 0, total: 0 };
    existing.txCount += 1;
    existing.supply += Math.round(supply);
    existing.vat += Math.round(vat);
    existing.total += Math.round(netAmt);
    orgMap.set(org, existing);
  }

  const cardSummaries: CardOrgSummary[] = [];
  for (const [org, stats] of orgMap.entries()) {
    const docId = `card|${quarter}|${org}`;
    const docData = {
      id: docId,
      kind: 'PURCHASE',
      doc_type: 'CARD',
      source: 'CARD',
      period: quarter,
      counterparty_name: org,
      counterparty_biz_no: '',
      supply: stats.supply,
      vat: stats.vat,
      supplyAmount: stats.supply,
      vatAmount: stats.vat,
      totalAmount: stats.total,
      taxType: 'TAXABLE',
      type: 'PURCHASE',
      issue_date: range.to,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      organization: org,
      tx_count: stats.txCount,
    };

    await deps.db
      .collection(`Companies/${deps.company_code}/VatTransactions`)
      .doc(docId)
      .set(docData, { merge: true });

    cardSummaries.push({
      organization: org,
      txCount: stats.txCount,
      supply: stats.supply,
      vat: stats.vat,
      total: stats.total,
      docId,
    });
  }

  return {
    quarter,
    cardSummaries,
    totalInsertedOrUpdated: cardSummaries.length,
  };
}
