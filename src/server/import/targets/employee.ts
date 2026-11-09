import type { ImportTarget } from './types';
import { createEmployee, employeeInput } from '@/server/hr/w4/employee';

export const employeeTarget: ImportTarget = {
  type: 'employee',
  table: 'app.employee',
  sourceKeyField: 'employee_no',
  fields: {
    employee_no: { required: true, maxLength: 50 },
    name: { required: true, maxLength: 200 },
    hired_on: { required: true },
    terminated_on: { required: false },
  },

  async validateRow(_client, _companyId, normalized) {
    const errors: string[] = [];
    const parsed = employeeInput.safeParse(normalized);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(issue.code === 'custom' ? 'INVALID_TERMINATION_DATE' : `INVALID_${issue.path.join('_').toUpperCase()}`);
      }
    }
    return errors;
  },

  async insert(client, companyId, memberId, normalized) {
    const res = await createEmployee(client, companyId, null, memberId, {
      employee_no: String(normalized.employee_no).trim(),
      name: String(normalized.name).trim(),
      hired_on: String(normalized.hired_on).trim(),
      terminated_on: normalized.terminated_on ? String(normalized.terminated_on).trim() : null,
    });
    return res.id;
  },

  async cancel(client, companyId, memberId, targetId, reason) {
    await client.query(
      `UPDATE app.employee
       SET cancelled_at = clock_timestamp(),
           cancelled_by = $1,
           cancel_reason = $2,
           updated_at = clock_timestamp(),
           updated_by = $1
       WHERE company_id = $3 AND id = $4`,
      [memberId, reason, companyId, targetId]
    );
  },
};
