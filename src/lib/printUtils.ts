import { pickBarcodeFormat } from '@/lib/barcode/format';

export interface PrintItem {
  item_name: string;
  sku_code: string;
  quantity: number;
  unit: string;
  status: string;
  folder_id?: string;
  list_id?: string;
}

export function renderBarcodeSvg(
  JsBarcode: (svg: SVGElement, value: string, options?: Record<string, unknown>) => void,
  code: string,
  format?: string
): string {
  if (typeof document === "undefined" || !code) return "";
  const options: Record<string, unknown> = {
    height: 40,
    width: 1.5,
    margin: 0,
    displayValue: false,
    ...(format ? { format } : {}),
  };
  try {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "barcode");
    JsBarcode(svg, code, options);
    return svg.outerHTML;
  } catch (err) {
    if (format && format.toUpperCase() !== "CODE128") {
      try {
        const retrySvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        retrySvg.setAttribute("class", "barcode");
        JsBarcode(retrySvg, code, {
          ...options,
          format: "CODE128",
        });
        return retrySvg.outerHTML;
      } catch (retryErr) {
        console.warn("Barcode retry with CODE128 failed for", code, retryErr);
        return "";
      }
    }
    console.warn("Barcode rendering failed for", code, err);
    return "";
  }
}

export const printItems = async (
  title: string,
  items: PrintItem[],
  includeBarcode: boolean = true
): Promise<void> => {
  let JsBarcode: ((svg: SVGElement, value: string, options?: Record<string, unknown>) => void) | null = null;
  if (includeBarcode && items.some((item) => item.sku_code)) {
    try {
      const mod = await import("jsbarcode");
      JsBarcode = (mod.default || mod) as unknown as (
        svg: SVGElement,
        value: string,
        options?: Record<string, unknown>
      ) => void;
    } catch (e) {
      console.warn("Failed to load jsbarcode dynamically", e);
    }
  }

  // Create an iframe to print from so we don't mess up the current document
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    console.error("Could not create print iframe");
    return;
  }

  const currentDate = new Date().toLocaleDateString("ko-KR", {
    timeZone: "Asia/Seoul", year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  // Generate table rows
  const rowsHtml = items
    .map((item, index) => {
      let barcodeHtml = item.sku_code || "-";
      if (includeBarcode && item.sku_code) {
        const format = pickBarcodeFormat(item.sku_code);
        const svgString = JsBarcode ? renderBarcodeSvg(JsBarcode, item.sku_code, format) : "";
        barcodeHtml = svgString
          ? `${svgString}<div style="font-size: 10px; margin-top: 2px;">${item.sku_code}</div>`
          : item.sku_code;
      }

      return `
    <tr>
      <td style="text-align: center;">${index + 1}</td>
      <td><strong>${item.item_name || "-"}</strong></td>
      <td style="text-align: center;">
        ${barcodeHtml}
      </td>
      <td style="text-align: center; font-weight: bold;">${item.quantity || 0}</td>
      <td style="text-align: center;">${item.unit || "개"}</td>
      <td style="text-align: center;">${
        item.status === "정상"
          ? "🟢 정상"
          : item.status === "부족"
          ? "🟡 부족"
          : item.status === "경고"
          ? "🔴 경고"
          : item.status || "-"
      }</td>
    </tr>
  `;
    })
    .join("");

  const html = `
    <!DOCTYPE html>
    <html lang="ko">
    <head>
      <meta charset="UTF-8">
      <title>${title} - 인쇄</title>
      <style>
        @page { size: A4 portrait; margin: 15mm; }
        body { font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; color: #333; margin: 0; padding: 0; }
        .header { text-align: center; margin-bottom: 20px; border-bottom: 2px solid #333; padding-bottom: 10px; }
        .header h1 { margin: 0; font-size: 24px; color: #111; }
        .header p { margin: 5px 0 0 0; font-size: 12px; color: #666; }
        table { width: 100%; border-collapse: collapse; font-size: 13px; }
        th, td { border: 1px solid #ddd; padding: 8px; }
        th { background-color: #f8f9fa; color: #333; font-weight: bold; text-align: center; }
        tr:nth-child(even) { background-color: #fafafa; }
        .footer { margin-top: 30px; text-align: right; font-size: 11px; color: #888; }
        .barcode { max-width: 100%; height: auto; }
      </style>
    </head>
    <body>
      <div class="header">
        <h1>${title}</h1>
        <p>인쇄 일시: ${currentDate} | 총 품목 수: ${items.length}개</p>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width: 5%;">No.</th>
            <th style="width: 25%;">품목명</th>
            <th style="width: 30%;">바코드 (SKU)</th>
            <th style="width: 10%;">수량</th>
            <th style="width: 10%;">단위</th>
            <th style="width: 20%;">상태</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
      <div class="footer">Powered by COVILONE</div>
    </body>
    </html>
  `;

  doc.open();
  doc.write(html);
  doc.close();

  // Wait for images to render
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      document.body.removeChild(iframe);
    }, 1000);
  }, 500);
};
