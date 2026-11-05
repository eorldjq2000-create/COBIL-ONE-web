import ExcelJS from 'exceljs';
import type { MonthlyCostRun } from './types';

export async function generateCostRunExcel(run: MonthlyCostRun): Promise<ExcelJS.Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'COBIL-ONE';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(`원가실적_${run.month}`);

  sheet.columns = [
    { header: '생산지시번호', key: 'order_id', width: 18 },
    { header: '제품명', key: 'product_name', width: 22 },
    { header: '수량', key: 'quantity', width: 12 },
    { header: '표준원가(원)', key: 'standard_total_cost', width: 16 },
    { header: '실제원가(원)', key: 'actual_total_cost', width: 16 },
    { header: '원가차이(원)', key: 'total_variance', width: 16 },
    { header: '주원인', key: 'primary_cause', width: 14 },
    { header: '재료가격차이', key: 'material_price_variance', width: 15 },
    { header: '재료수량차이', key: 'material_qty_variance', width: 15 },
    { header: '노무임률차이', key: 'labor_rate_variance', width: 15 },
    { header: '노무능률차이', key: 'labor_eff_variance', width: 15 },
    { header: '간접비차이', key: 'overhead_variance', width: 15 },
  ];

  // 스타일 설정
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E293B' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

  for (const o of run.orders) {
    const row = sheet.addRow({
      order_id: o.order_id,
      product_name: o.product_name,
      quantity: o.quantity,
      standard_total_cost: o.standard_total_cost,
      actual_total_cost: o.actual_total_cost,
      total_variance: o.total_variance,
      primary_cause: o.primary_cause,
      material_price_variance: o.material_price_variance,
      material_qty_variance: o.material_qty_variance,
      labor_rate_variance: o.labor_rate_variance,
      labor_eff_variance: o.labor_eff_variance,
      overhead_variance: o.overhead_variance,
    });

    row.alignment = { vertical: 'middle' };
  }

  // 합계 행 추가
  const totalRow = sheet.addRow({
    order_id: '합계',
    product_name: '-',
    quantity: run.orders.reduce((sum, o) => sum + o.quantity, 0),
    standard_total_cost: run.total_standard_cost,
    actual_total_cost: run.total_actual_cost,
    total_variance: run.total_variance,
    primary_cause: '-',
    material_price_variance: run.orders.reduce((sum, o) => sum + o.material_price_variance, 0),
    material_qty_variance: run.orders.reduce((sum, o) => sum + o.material_qty_variance, 0),
    labor_rate_variance: run.orders.reduce((sum, o) => sum + o.labor_rate_variance, 0),
    labor_eff_variance: run.orders.reduce((sum, o) => sum + o.labor_eff_variance, 0),
    overhead_variance: run.orders.reduce((sum, o) => sum + o.overhead_variance, 0),
  });
  totalRow.font = { bold: true };

  const excludedCount = run.excluded_count ?? run.excluded_orders?.length ?? (run.excluded?.length || 0);
  const statusRow = sheet.addRow({
    order_id: `[실행상태: ${run.status}]`,
    product_name: `[제외건수: ${excludedCount}건]`,
  });
  statusRow.font = { bold: true, color: { argb: run.status === 'CONFIRMED' ? 'FF15803D' : 'FFB45309' } };

  return workbook.xlsx.writeBuffer();
}
