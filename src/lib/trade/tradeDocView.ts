import { TradeAccess, canSeeLcFields } from './tradeAccess';

function extractKeyValue(docType: unknown, fields: Record<string, any> | null | undefined): string {
  if (!fields || typeof fields !== 'object') return '';
  let raw: unknown = null;
  if (docType === 'BL') {
    raw = fields.bl_number?.value;
  } else if (docType === 'INVOICE') {
    raw = fields.invoice_number?.value;
  } else if (docType === 'PACKING') {
    raw = fields.packing_number?.value;
  }
  return typeof raw === 'string' ? raw : '';
}

function countUncertain(fields: Record<string, any> | null | undefined): number {
  if (!fields || typeof fields !== 'object') return 0;
  let count = 0;
  for (const key of Object.keys(fields)) {
    const st = fields[key]?.status;
    if (st === 'UNCERTAIN' || st === 'FAILED_CHECK') {
      count++;
    }
  }
  return count;
}

export function toDocView(
  id: string,
  d: Record<string, any>,
  access: TradeAccess
): Record<string, unknown> {
  const files = Array.isArray(d.files)
    ? d.files.map((f: any, n: number) => ({
        n,
        mime: f.mime,
        size_bytes: f.size_bytes,
        pages: f.pages === undefined ? null : f.pages,
      }))
    : [];

  const engine =
    d.engine === null || d.engine === undefined
      ? null
      : {
          model_version: d.engine.model_version,
          retried_fields: d.engine.retried_fields,
          retry_provider: d.engine.retry_provider,
        };

  const res: Record<string, unknown> = {
    id,
    doc_type: d.doc_type,
    status: d.status,
    error: d.error === null || d.error === undefined ? null : { code: d.error.code },
    page_count: d.page_count === undefined ? null : d.page_count,
    files,
    engine,
    fields: d.fields === null || d.fields === undefined ? {} : d.fields,
    history: Array.isArray(d.history) ? d.history : [],
    shipment_id: d.shipment_id === undefined ? null : d.shipment_id,
    confirmed_by: d.confirmed_by === undefined ? null : d.confirmed_by,
    confirmed_at: d.confirmed_at === undefined ? null : d.confirmed_at,
    void_reason: d.void_reason === undefined ? null : d.void_reason,
    branch_uid: d.branch_uid === undefined ? null : d.branch_uid,
    created_at: d.created_at,
    created_by: d.created_by,
    updated_at: d.updated_at,
    rev: d.rev,
  };

  if (canSeeLcFields(access)) {
    res.lc_id = d.lc_id === undefined ? null : d.lc_id;
    res.lc_check = d.lc_check === undefined ? null : d.lc_check;
  }

  return res;
}

export function toListItem(
  id: string,
  d: Record<string, any>,
  access: TradeAccess
): Record<string, unknown> {
  const item: Record<string, unknown> = {
    id,
    doc_type: d.doc_type,
    key_value: extractKeyValue(d.doc_type, d.fields),
    status: d.status,
    uncertain_count: countUncertain(d.fields),
    created_at: d.created_at,
  };

  if (canSeeLcFields(access)) {
    item.lc_summary =
      d.lc_check === null || d.lc_check === undefined
        ? null
        : {
            lc_id: d.lc_check.lc_id,
            counts: d.lc_check.counts,
          };
  }

  return item;
}
