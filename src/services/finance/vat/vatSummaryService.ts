export interface SourceStats {
  salesCount: number;
  salesSupply: number;
  salesVat: number;
  purchaseCount: number;
  purchaseSupply: number;
  purchaseVat: number;
  totalCount: number;
  totalSupply: number;
  totalVat: number;
}

export interface VatQuarterSummaryResult {
  quarter: string;
  bySource: Record<string, SourceStats>;
  totals: {
    salesSupply: number;
    salesVat: number;
    purchaseSupply: number;
    purchaseVat: number;
    netVatPayable: number;
  };
  differences?: {
    salesSupplyDiff: number;
    salesVatDiff: number;
    purchaseSupplyDiff: number;
    purchaseVatDiff: number;
  };
}

function emptySourceStats(): SourceStats {
  return {
    salesCount: 0,
    salesSupply: 0,
    salesVat: 0,
    purchaseCount: 0,
    purchaseSupply: 0,
    purchaseVat: 0,
    totalCount: 0,
    totalSupply: 0,
    totalVat: 0,
  };
}

export async function getVatQuarterSummary(deps: {
  db: any;
  company_code: string;
  quarter: string;
}): Promise<VatQuarterSummaryResult> {
  const { quarter } = deps;
  const snap = await deps.db
    .collection(`Companies/${deps.company_code}/VatTransactions`)
    .where('period', '==', quarter)
    .get();

  const bySource: Record<string, SourceStats> = {
    EXCEL: emptySourceStats(),
    POPBILL_HOMETAX: emptySourceStats(),
    CARD: emptySourceStats(),
  };

  for (const doc of snap.docs) {
    const data = doc.data();
    if (!data) continue;

    const source = String(data.source || 'EXCEL').toUpperCase();
    if (!bySource[source]) {
      bySource[source] = emptySourceStats();
    }
    const stats = bySource[source];
    const isSales = data.kind === 'SALES' || data.type === 'SALES';
    const supply = Number(data.supply ?? data.supplyAmount ?? 0);
    const vat = Number(data.vat ?? data.vatAmount ?? 0);

    stats.totalCount += 1;
    stats.totalSupply += supply;
    stats.totalVat += vat;

    if (isSales) {
      stats.salesCount += 1;
      stats.salesSupply += supply;
      stats.salesVat += vat;
    } else {
      stats.purchaseCount += 1;
      stats.purchaseSupply += supply;
      stats.purchaseVat += vat;
    }
  }

  let totalSalesSupply = 0;
  let totalSalesVat = 0;
  let totalPurchaseSupply = 0;
  let totalPurchaseVat = 0;

  for (const stats of Object.values(bySource)) {
    totalSalesSupply += stats.salesSupply;
    totalSalesVat += stats.salesVat;
    totalPurchaseSupply += stats.purchaseSupply;
    totalPurchaseVat += stats.purchaseVat;
  }

  const result: VatQuarterSummaryResult = {
    quarter,
    bySource,
    totals: {
      salesSupply: totalSalesSupply,
      salesVat: totalSalesVat,
      purchaseSupply: totalPurchaseSupply,
      purchaseVat: totalPurchaseVat,
      netVatPayable: totalSalesVat - totalPurchaseVat,
    },
  };

  const excel = bySource.EXCEL;
  const hometax = bySource.POPBILL_HOMETAX;
  if (excel && hometax && (excel.totalCount > 0 || hometax.totalCount > 0)) {
    result.differences = {
      salesSupplyDiff: excel.salesSupply - hometax.salesSupply,
      salesVatDiff: excel.salesVat - hometax.salesVat,
      purchaseSupplyDiff: excel.purchaseSupply - hometax.purchaseSupply,
      purchaseVatDiff: excel.purchaseVat - hometax.purchaseVat,
    };
  }

  return result;
}
