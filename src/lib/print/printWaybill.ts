import { escapeHtml } from './printLabels';
import { renderBarcodeSvg } from '@/lib/printUtils';
import { DateLike, formatKstDateTime } from '@/lib/kst';
import { getCarrierName, resolveCarrier } from '@/lib/logistics/waybill/carriers';

export interface WaybillPrintShipment {
  id?: string;
  shipment_no?: string;
  client_name?: string;
  client?: string;
  carrier_name?: string;
  carrier_code?: string;
  carrier?: string;
  total_boxes?: number;
  box_count?: number;
  shipped_at?: DateLike;
  created_at?: DateLike;
  printed_at?: DateLike;
  [key: string]: unknown;
}

export interface WaybillPrintRecord {
  tracking_number: string;
  carrier_code?: string;
  carrier_name?: string;
  carrier?: string;
  boxes?: number;
  status?: string;
  status_text?: string;
  [key: string]: unknown;
}

export function resolveWaybillCarrierName(carrierName?: string, carrierCode?: string, freeText?: string): string {
  if (carrierName && carrierName.trim()) return carrierName.trim();
  if (carrierCode && carrierCode.trim()) return getCarrierName(carrierCode.trim());
  if (freeText && freeText.trim()) {
    const resolved = resolveCarrier(freeText);
    return resolved !== 'ETC' ? getCarrierName(resolved) : freeText.trim();
  }
  return '';
}

export function buildWaybillSheetHtml(
  shipment: WaybillPrintShipment = {},
  waybills: WaybillPrintRecord[] = [],
  svgs: Record<string, string> = {}
): string {
  const shipmentNo = (shipment.shipment_no || shipment.id || '-').trim();
  const clientName = (shipment.client_name || shipment.client || '-').trim();
  const defaultCarrier = resolveWaybillCarrierName(shipment.carrier_name, shipment.carrier_code, shipment.carrier) || '-';

  const totalBoxes =
    typeof shipment.total_boxes === 'number'
      ? shipment.total_boxes
      : typeof shipment.box_count === 'number'
      ? shipment.box_count
      : waybills.reduce((sum, w) => sum + (typeof w.boxes === 'number' && w.boxes > 0 ? w.boxes : 1), 0);

  const printDate = shipment.printed_at || shipment.shipped_at || shipment.created_at || new Date();
  const formattedDate = formatKstDateTime(printDate);

  const rowsHtml =
    waybills.length === 0
      ? `<tr><td colspan="5" class="empty-cell">등록된 운송장 정보가 없습니다.</td></tr>`
      : waybills
          .map((wb, index) => {
            const rawNo = (wb.tracking_number || '').trim();
            const cleanNo = rawNo.replace(/[\s-]+/g, '');
            const displayNo = escapeHtml(rawNo);
            const boxCount = typeof wb.boxes === 'number' && wb.boxes > 0 ? wb.boxes : 1;
            const carrier = resolveWaybillCarrierName(wb.carrier_name, wb.carrier_code, wb.carrier) || defaultCarrier;
            const svgHtml = svgs[wb.tracking_number] || svgs[rawNo] || (cleanNo ? svgs[cleanNo] : '') || '';

            return `        <tr>
          <td>${index + 1}</td>
          <td>${boxCount}박스</td>
          <td>${escapeHtml(carrier)}</td>
          <td><div class="waybill-no">${displayNo || '-'}</div></td>
          <td><div class="waybill-barcode">${svgHtml}</div></td>
        </tr>`;
          })
          .join('\n');

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <title>운송장 출력 시트</title>
  <style>
    @page { size: A4 portrait; margin: 15mm; }
    body { font-family: 'Pretendard', -apple-system, BlinkMacSystemFont, 'Malgun Gothic', sans-serif; margin: 0; padding: 0; color: #111; }
    .sheet-header { border-bottom: 2px solid #222; padding-bottom: 8px; margin-bottom: 14px; }
    .sheet-title { font-size: 20px; font-weight: 700; margin: 0 0 10px 0; }
    .sheet-summary { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px 16px; font-size: 13px; }
    .summary-row { display: flex; }
    .summary-label { font-weight: 700; width: 85px; color: #555; }
    .summary-value { flex: 1; word-break: break-all; }
    table.waybill-table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 12px; }
    table.waybill-table th, table.waybill-table td { border: 1px solid #ccc; padding: 8px 6px; text-align: center; vertical-align: middle; }
    table.waybill-table th { background-color: #f7f7f8; font-weight: 700; }
    .waybill-no { font-family: monospace; font-size: 12px; font-weight: 600; }
    .waybill-barcode { display: flex; justify-content: center; }
    .waybill-barcode svg { max-width: 100%; height: 36px; }
    .empty-cell { padding: 24px !important; color: #888; }
  </style>
</head>
<body>
  <div class="waybill-sheet">
    <div class="sheet-header">
      <h1 class="sheet-title">출하 운송장 시트</h1>
      <div class="sheet-summary">
        <div class="summary-row"><span class="summary-label">출하번호:</span><span class="summary-value">${escapeHtml(shipmentNo)}</span></div>
        <div class="summary-row"><span class="summary-label">거래처:</span><span class="summary-value">${escapeHtml(clientName)}</span></div>
        <div class="summary-row"><span class="summary-label">택배사:</span><span class="summary-value">${escapeHtml(defaultCarrier)}</span></div>
        <div class="summary-row"><span class="summary-label">총 박스 수:</span><span class="summary-value">${totalBoxes}박스</span></div>
        <div class="summary-row"><span class="summary-label">출력일시:</span><span class="summary-value">${escapeHtml(formattedDate)}</span></div>
      </div>
    </div>
    <table class="waybill-table">
      <thead>
        <tr>
          <th style="width: 8%;">No.</th>
          <th style="width: 14%;">박스 수</th>
          <th style="width: 20%;">택배사</th>
          <th style="width: 28%;">운송장 번호</th>
          <th style="width: 30%;">바코드 (Code128)</th>
        </tr>
      </thead>
      <tbody>
${rowsHtml}
      </tbody>
    </table>
  </div>
</body>
</html>`;
}

export async function printWaybills(
  shipment: WaybillPrintShipment,
  waybills: WaybillPrintRecord[]
): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  let JsBarcode: ((svg: SVGElement, value: string, options?: Record<string, unknown>) => void) | null = null;
  if (waybills.some((w) => Boolean(w.tracking_number))) {
    try {
      const mod = await import('jsbarcode');
      JsBarcode = (mod.default || mod) as unknown as (svg: SVGElement, value: string, options?: Record<string, unknown>) => void;
    } catch (e) {
      console.warn('Failed to load jsbarcode dynamically', e);
    }
  }

  const svgs: Record<string, string> = {};
  if (JsBarcode) {
    for (const wb of waybills) {
      const raw = wb.tracking_number?.trim();
      if (raw && !svgs[raw]) {
        const clean = raw.replace(/[\s-]+/g, '');
        const svg = renderBarcodeSvg(JsBarcode, clean || raw, 'CODE128');
        svgs[raw] = svg;
        if (clean) svgs[clean] = svg;
      }
    }
  }

  const html = buildWaybillSheetHtml(shipment, waybills, svgs);
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    console.error('Could not open print window');
    return;
  }
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();

  setTimeout(() => {
    printWindow.focus();
    printWindow.print();
  }, 500);
}

export const printWaybillSheet = printWaybills;
