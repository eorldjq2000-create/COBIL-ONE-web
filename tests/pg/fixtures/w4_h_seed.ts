import { randomUUID } from 'node:crypto';
import type { W4Env } from './w4_h_env';

export async function seedEmployee(env: W4Env, company = env.seed.companyAId, branch: string | null = env.seed.branchAId) {
  const id = randomUUID();
  await env.admin.query(`INSERT INTO app.employee (id,company_id,branch_id,employee_no,name,hired_on,status)
    VALUES ($1,$2,$3,$4,'W4 employee','2020-01-01','ACTIVE')`, [id, company, branch, id]);
  return id;
}
export async function seedPattern(env: W4Env, start = '22:00', end = '06:00', company = env.seed.companyAId) {
  const id = randomUUID();
  await env.admin.query(`INSERT INTO app.shift_pattern (id,company_id,code,name,start_time,end_time,break_minutes)
    VALUES ($1,$2,$3,'W4 pattern',$4::time,$5::time,60)`, [id, company, id, start, end]);
  return id;
}
export async function seedAssignment(env: W4Env, employee: string, pattern: string, date: string) {
  const id = randomUUID();
  await env.admin.query(`INSERT INTO app.shift_assignment
    (id,company_id,branch_id,employee_id,shift_pattern_id,work_date)
    VALUES ($1,$2,$3,$4,$5,$6::date)`, [id, env.seed.companyAId, env.seed.branchAId, employee, pattern, date]);
  return id;
}
