import { renderBarcodeSvg } from '@/lib/printUtils';
import { carrierLabel, fareLabel } from '@/components/settings/parcel/carrierContract.logic';
import type { IssueItem } from '@/app/[lang]/orders/shipments/components/parcel/issueState.logic';

export interface ParcelLabel {
  tracking_number: string;
  carrier_label: string;
  seq: number;
  total: number;
  recipient: { name: string; phone: string; zip: string; address: string; address_detail?: string };
  sender: { name: string; phone: string; zip: string; address: string; address_detail?: string } | null;
  item_name: string;
  size: string;
  fare_label: string;
  shipment_no: string;
  env_test: boolean;
}

export function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function buildParcelLabelsHtml(labels: ParcelLabel[], svgs: Record<string, string> = {}): string {
  const cards = labels.map((l) => {
    const rawNo = l.tracking_number.trim();
    const cleanNo = rawNo.replace(/[\s-]+/g, '');
    const svg = svgs[rawNo] || svgs[cleanNo] || '';
    const envBanner = l.env_test ? '<div style="background:#fee2e2;color:#b91c1c;font-weight:bold;text-align:center;padding:4px;margin-bottom:8px;font-size:12px;">시험 — 실제 배송 불가</div>' : '';
    const senderHtml = l.sender ? `
      <div style="font-size:11px;color:#475569;margin-top:6px;border-top:1px dashed #cbd5e1;padding-top:4px;">
        <strong>보내는 분:</strong> ${escapeHtml(l.sender.name)} (${escapeHtml(l.sender.phone)})<br/>
        [${escapeHtml(l.sender.zip)}] ${escapeHtml(l.sender.address)} ${escapeHtml(l.sender.address_detail || '')}
      </div>` : '';

    return `
      <div class="label-card" style="page-break-after:always;border:2px solid #0f172a;border-radius:8px;padding:16px;margin-bottom:16px;box-sizing:border-box;font-family:sans-serif;">
        ${envBanner}
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f172a;padding-bottom:6px;margin-bottom:8px;">
          <span style="font-size:16px;font-weight:bold;">${escapeHtml(l.carrier_label)}</span>
          <span style="font-size:14px;font-weight:bold;">(${l.seq}/${l.total})</span>
          <span style="font-size:12px;background:#e2e8f0;padding:2px 6px;border-radius:4px;">${escapeHtml(l.fare_label)}</span>
        </div>
        <div style="text-align:center;margin:8px 0;">
          <div style="font-family:monospace;font-size:15px;font-weight:bold;letter-spacing:1px;margin-bottom:4px;">${escapeHtml(l.tracking_number)}</div>
          <div style="display:flex;justify-content:center;">${svg}</div>
        </div>
        <div style="border-top:2px solid #0f172a;padding-top:8px;">
          <div style="font-size:13px;font-weight:bold;margin-bottom:4px;">
            받는 분: ${escapeHtml(l.recipient.name)} <span style="font-weight:normal;color:#334155;">(${escapeHtml(l.recipient.phone)})</span>
          </div>
          <div style="font-size:12px;color:#1e293b;line-height:1.4;">
            [${escapeHtml(l.recipient.zip)}] ${escapeHtml(l.recipient.address)} ${escapeHtml(l.recipient.address_detail || '')}
          </div>
        </div>
        ${senderHtml}
        <div style="display:flex;justify-content:space-between;font-size:11px;color:#64748b;margin-top:8px;border-top:1px solid #e2e8f0;padding-top:4px;">
          <span>품목: ${escapeHtml(l.item_name)} (${escapeHtml(l.size)})</span>
          <span>출하: ${escapeHtml(l.shipment_no)}</span>
        </div>
      </div>
    `;
  }).join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>라벨 인쇄</title>
  <style>@page{size:auto;margin:8mm;}body{margin:0;padding:0;}@media print{.label-card{page-break-after:always;}}</style>
  </head><body>${cards}</body></html>`;
}

export function labelsFromIssues(
  issues: IssueItem[],
  shipmentNo: string,
  contracts: { carrier_code: string; sender?: any }[],
  t: (k: string) => string
): ParcelLabel[] {
  const issued = issues.filter((i) => i.state === 'ISSUED' && i.tracking_number && i.recipient);
  const groups: Record<string, IssueItem[]> = {};

  for (const item of issued) {
    const id = item.issue_id;
    const prefix = id.includes('_') ? id.substring(0, id.lastIndexOf('_')) : id;
    if (!groups[prefix]) groups[prefix] = [];
    groups[prefix].push(item);
  }

  const result: ParcelLabel[] = [];

  for (const prefix of Object.keys(groups)) {
    const list = groups[prefix];
    list.sort((a, b) => {
      const na = Number(a.issue_id.split('_').pop()) || 0;
      const nb = Number(b.issue_id.split('_').pop()) || 0;
      return na - nb;
    });

    const total = list.length;
    list.forEach((item, index) => {
      const contract = contracts.find((c) => c.carrier_code === item.carrier_code);
      const sender = contract?.sender ? contract.sender : null;
      result.push({
        tracking_number: item.tracking_number as string,
        carrier_label: carrierLabel(item.carrier_code as any, t),
        seq: index + 1,
        total,
        recipient: item.recipient,
        sender,
        item_name: item.parcel?.item_name || '',
        size: item.parcel?.size || 'S',
        fare_label: fareLabel((item.parcel?.fare_type || 'CREDIT') as any, t),
        shipment_no: shipmentNo,
        env_test: item.issue_env !== 'live',
      });
    });
  }

  return result;
}

export async function printParcelLabels(labels: ParcelLabel[]): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  let JsBarcode: ((svg: SVGElement, value: string, options?: Record<string, unknown>) => void) | null = null;
  if (labels.some((l) => Boolean(l.tracking_number))) {
    try {
      const mod = await import('jsbarcode');
      JsBarcode = (mod.default || mod) as any;
    } catch (e) {
      console.warn('Failed to load jsbarcode', e);
    }
  }

  const svgs: Record<string, string> = {};
  if (JsBarcode) {
    for (const l of labels) {
      const raw = l.tracking_number.trim();
      if (raw && !svgs[raw]) {
        const clean = raw.replace(/[\s-]+/g, '');
        const svg = renderBarcodeSvg(JsBarcode, clean || raw, 'CODE128');
        svgs[raw] = svg;
        if (clean) svgs[clean] = svg;
      }
    }
  }

  const html = buildParcelLabelsHtml(labels, svgs);
  const win = window.open('', '_blank');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
  setTimeout(() => {
    win.focus();
    win.print();
  }, 500);
}
