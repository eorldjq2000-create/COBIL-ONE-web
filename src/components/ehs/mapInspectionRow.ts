// PGR133: 안전점검 목록 행 → 화면 항목. 저장 본문(InspectionModal.tsx payloadResult)은 result jsonb 안에 판정·제목·구역·점검표를 둔다.
export function mapInspectionRow(i: any, companyId: string) {
  const r = i.result && typeof i.result === 'object' ? i.result : {};
  return {
    ...i,
    id: i.id || i.inspection_no || crypto.randomUUID(),
    company_code: i.company_id || i.company_code || companyId,
    branch_uid: i.tax_unit_id || i.branch_uid || '',
    title: r.title || i.title || i.inspection_no || '안전점검',
    inspection_date: i.inspected_on || i.inspection_date || i.created_at || '',
    inspection_type: r.inspection_type || i.inspection_type || 'REGULAR',
    target_area: r.target_area || i.target_area || (i.equipment_id ? `설비 ${i.equipment_id}` : '전 구역'),
    inspector_id: i.inspector_id || '',
    inspector_name: i.inspector_name || '점검자',
    checklist: Array.isArray(r.checklist) ? r.checklist : Array.isArray(i.checklist) ? i.checklist : [],
    result: typeof i.result === 'string' ? i.result : r.result || r.status || 'PASS',
    action_required_note: r.action_required_note || i.action_required_note || '',
    status: i.status || 'OPEN',
  };
}
