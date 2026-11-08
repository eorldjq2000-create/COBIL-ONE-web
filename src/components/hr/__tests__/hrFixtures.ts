export const companyId = '11111111-1111-4111-8111-111111111111';
export const branchId = '22222222-2222-4222-8222-222222222222';
export const memberId = '33333333-3333-4333-8333-333333333333';
export const employeeId = '44444444-4444-4444-8444-444444444444';
export const cycleId = '55555555-5555-4555-8555-555555555555';
export const projectId = '66666666-6666-4666-8666-666666666666';
export const taskId = '77777777-7777-4777-8777-777777777777';
export const id = '88888888-8888-4888-8888-888888888888';
export const otherId = '99999999-9999-4999-8999-999999999999';
export const base = { id, row_version: 3 };

export function fixtures(): Record<string, Record<string, unknown>[]> {
  return {
    employees: [{ id: employeeId, row_version: 1, member_id: memberId, employee_no: 'E-01',
      name: '홍직원', hired_on: '2025-01-01', terminated_on: null, status: 'ACTIVE' }],
    'employment-contracts': [{ ...base, employee_id: employeeId, contract_type: '정규직',
      starts_on: '2026-01-01', ends_on: null }],
    'evaluation-cycles': [{ id: cycleId, row_version: 1, name: '하반기 평가', starts_on: '2026-07-01', ends_on: '2026-12-31' }],
    evaluations: [{ ...base, cycle_id: cycleId, employee_id: employeeId, evaluator_id: memberId,
      status: 'DRAFT', achievement_score: '35.00', competency_score: '40.00', evaluator_type: 'SELF',
      self_score: null, manager_score: null, executive_score: null, weighted_total_score: null,
      grade: null, mbo_status: 'SELF_PENDING' }],
    projects: [{ id: projectId, row_version: 1, project_code: 'P-01', name: '현장 프로젝트' }],
    'project-tasks': [{ id: taskId, row_version: 2, project_id: projectId, title: '현장 점검',
      assignee_id: memberId, planned_minutes: 90 }],
    timesheets: [{ ...base, member_id: memberId, project_id: projectId, project_task_id: taskId,
      work_date: '2026-11-08', minutes: 45, status: 'DRAFT' }],
    'job-postings': [{ id: projectId, row_version: 1, posting_no: 'JOB-1', title: '품질 담당 채용',
      opened_on: '2026-11-01', closes_on: null, privacy_notice_version: 'v1' }],
    candidates: [{ id: otherId, row_version: 1, contact_masked: '010-****-1234',
      consented_at: '2026-11-01T00:00:00Z', retention_until: '2029-11-01T00:00:00Z' }],
    applications: [{ ...base, job_posting_id: projectId, candidate_id: otherId,
      applied_at: '2026-11-01T00:00:00Z', status: 'APPLIED' }],
    'download-logs': [{ ...base, applicant_id: otherId, downloaded_by: memberId, downloaded_at: '2026-11-08T00:00:00Z' }],
    'attendance-events': [{ ...base, employee_id: employeeId, event_type: 'CLOCK_IN',
      occurred_at: '2026-11-01T00:00:00Z', source: 'HR_WEB', correction_of_id: null }],
    'attendance-days': [{ ...base, employee_id: employeeId, work_date: '2026-11-08',
      scheduled_minutes: 480, worked_minutes: 450, overtime_minutes: 30, status: 'DRAFT' }],
    'leave-policies': [{ id: projectId, row_version: 1, code: 'ANNUAL', name: '기본 연차',
      valid_from: '2026-01-01', valid_to: null }],
    'leave-requests': [{ ...base, document_no: 'LR-1', employee_id: employeeId, leave_policy_id: projectId,
      starts_on: '2026-11-08', ends_on: '2026-11-08', units: '1.0000', status: 'DRAFT' }],
    'leave-ledgers': [{ ...base, employee_id: employeeId, leave_policy_id: projectId, event_date: '2026-11-01',
      units: '12.0000', event_type: 'ACCRUAL', source_type: 'POLICY', reversal_of_id: null }],
    'payroll-results': [{ ...base, payroll_run_id: projectId, employee_id: employeeId, attribution_month: '2026-11-01',
      payment_date: null, gross_amount_krw: '9007199254740993', deduction_amount_krw: '100', net_amount_krw: '9007199254740893' }],
    'insurance-profiles': [{ ...base, employee_id: employeeId, insurance_type: 'HEALTH', acquired_on: '2026-01-01',
      lost_on: null, monthly_compensation_krw: '3000000', status: 'ACTIVE' }],
    'insurance-events': [{ ...base, insurance_profile_id: id, event_type: 'ACQUIRED', event_date: '2026-01-01', status: 'PENDING' }],
    'insurance-ledgers': [{ ...base, employee_id: employeeId, insurance_type: 'HEALTH', period_month: '2026-11-01',
      employee_amount_krw: '50000', employer_amount_krw: '50000', adjustment_amount_krw: '0' }],
    'withholding-filings': [{ ...base, document_no: 'WHT-2026-11', period_month: '2026-11-01', status: 'DRAFT', filed_at: null }],
    'year-end-settlements': [{ ...base, tax_year: 2026, employee_id: employeeId, settlement_amount_krw: '-12000', status: 'DRAFT' }],
    'severance-pays': [{ ...base, resignation_id: projectId, employee_id: employeeId,
      service_days: 400, severance_amount_krw: '3000000', net_severance_krw: '2900000', payment_date: null, status: 'DRAFT' }],
    'statutory-educations': [{ id: projectId, row_version: 1, code: 'SAFETY', name: '현장 안전교육', category: 'SAFETY',
      legal_frequency_months: 12, target_audience: 'ALL', status: 'ACTIVE' }],
    'education-registrations': [{ ...base, education_id: projectId, employee_id: employeeId,
      registered_at: '2026-11-08T00:00:00Z', approved_by: null, notes: null, status: 'APPLIED' }],
    'education-records': [{ ...base, education_id: projectId, employee_id: employeeId, registration_id: id,
      completed_on: '2026-11-01', expires_on: null, institution: '교육원', status: 'COMPLETED' }],
  };
}
