import { renderBarcodeSvg } from '@/lib/printUtils';
import { pickBarcodeFormat } from '@/lib/barcode/format';

export interface LabelItem {
  item_name: string;
  sku_code?: string;
  unit?: string;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildLabelSheetHtml(
  items: LabelItem[],
  svgs: Record<string, string> = {},
  columns: number = 3
): string {
  const cardsHtml = items
    .map((item) => {
      const escapedName = escapeHtml(item.item_name || '');
      const hasSku = Boolean(item.sku_code);
      const escapedSku = item.sku_code ? escapeHtml(item.sku_code) : '';
      const svgHtml = item.sku_code && svgs[item.sku_code] ? svgs[item.sku_code] : '';

      return `      <div class="label-card">
        <div class="label-name" title="${escapedName}">${escapedName}</div>
        ${
          hasSku
            ? `<div class="label-barcode">${svgHtml}</div>
        <div class="label-sku">${escapedSku}</div>`
            : ''
        }
      </div>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <title>라벨 인쇄</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    body {
      font-family: 'Pretendard', -apple-system, BlinkMacSystemFont, 'Malgun Gothic', sans-serif;
      margin: 0;
      padding: 0;
      color: #111;
    }
    .doc-print {
      display: grid;
      grid-template-columns: repeat(${columns}, 1fr);
      gap: 6mm;
      width: 100%;
      box-sizing: border-box;
    }
    .grid-cols-${columns} {
      /* column indicator class */
    }
    .label-card {
      border: 1px dashed #bbb;
      border-radius: 4px;
      padding: 4mm;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      min-height: 35mm;
      page-break-inside: avoid;
    }
    .label-name {
      font-size: 11pt;
      font-weight: 700;
      line-height: 1.25;
      margin-bottom: 2mm;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      word-break: break-all;
    }
    .label-barcode {
      max-width: 100%;
      display: flex;
      justify-content: center;
    }
    .label-barcode svg {
      max-width: 100%;
      height: 32px;
    }
    .label-sku {
      font-size: 8pt;
      font-family: monospace;
      color: #444;
      margin-top: 1mm;
      word-break: break-all;
    }
  </style>
</head>
<body>
  <div class="doc-print grid-cols-${columns}">
${cardsHtml}
  </div>
</body>
</html>`;
}

export async function printLabels(
  items: LabelItem[],
  opts: { columns?: number } = { columns: 3 }
): Promise<void> {
  if (typeof document === 'undefined' || items.length === 0) return;

  const columns = opts.columns ?? 3;
  let JsBarcode: ((svg: SVGElement, value: string, options?: Record<string, unknown>) => void) | null = null;
  const itemsWithSku = items.filter((item) => Boolean(item.sku_code));

  if (itemsWithSku.length > 0) {
    try {
      const mod = await import('jsbarcode');
      JsBarcode = (mod.default || mod) as unknown as (
        svg: SVGElement,
        value: string,
        options?: Record<string, unknown>
      ) => void;
    } catch (e) {
      console.warn('Failed to load jsbarcode dynamically', e);
    }
  }

  const svgs: Record<string, string> = {};
  if (JsBarcode) {
    for (const item of itemsWithSku) {
      if (item.sku_code && !svgs[item.sku_code]) {
        svgs[item.sku_code] = renderBarcodeSvg(
          JsBarcode,
          item.sku_code,
          pickBarcodeFormat(item.sku_code)
        );
      }
    }
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    console.error('Could not create print iframe');
    return;
  }

  const html = buildLabelSheetHtml(items, svgs, columns);
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      document.body.removeChild(iframe);
    }, 1000);
  }, 500);
}
