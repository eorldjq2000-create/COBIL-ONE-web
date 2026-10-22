export function toLcView(id: string, d: Record<string, any>): Record<string, unknown> {
  const bankHolidays = Array.isArray(d?.bank_holidays) ? d.bank_holidays : [];

  return {
    id,
    lc_number: d?.lc_number ?? null,
    issuing_bank: d?.issuing_bank ?? null,
    applicant: d?.applicant ?? null,
    beneficiary: d?.beneficiary ?? null,
    client_id: d?.client_id ?? null,
    port_of_loading: d?.port_of_loading ?? null,
    port_of_discharge: d?.port_of_discharge ?? null,
    latest_shipment_date: d?.latest_shipment_date ?? null,
    expiry_date: d?.expiry_date ?? null,
    presentation_days: typeof d?.presentation_days === 'number' ? d.presentation_days : null,
    max_weight_kg: typeof d?.max_weight_kg === 'number' ? d.max_weight_kg : null,
    amount: d?.amount ?? null,
    currency: d?.currency ?? null,
    tolerance_pct: typeof d?.tolerance_pct === 'number' ? d.tolerance_pct : null,
    partial_shipment: d?.partial_shipment ?? null,
    bank_holidays: bankHolidays,
    memo: typeof d?.memo === 'string' ? d.memo : null,
    rev: typeof d?.rev === 'number' ? d.rev : null,
    archived_at: typeof d?.archived_at === 'number' ? d.archived_at : null,
    created_at: typeof d?.created_at === 'number' ? d.created_at : null,
    created_by: d?.created_by ?? null,
    updated_at: typeof d?.updated_at === 'number' ? d.updated_at : null,
    updated_by: d?.updated_by ?? null,
  };
}
