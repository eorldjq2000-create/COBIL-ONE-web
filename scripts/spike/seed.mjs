import fs from 'node:fs';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';

const { Client } = pg;

const env = dotenv.parse(fs.readFileSync('.env.spike.local'));
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function getOrCreateUser(email, password) {
  const { data: listData } = await supabase.auth.admin.listUsers();
  const existing = listData?.users?.find((u) => u.email === email);
  if (existing) {
    return existing;
  }
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  return data.user;
}

export async function seed() {
  console.log('Seeding Supabase Auth users...');
  const userAdmin = await getOrCreateUser('admin@cobil.test', 'Password123!');
  const userBranchA = await getOrCreateUser('branch_a@cobil.test', 'Password123!');

  console.log(`Auth Users:
    - Company Admin: ${userAdmin.id} (admin@cobil.test)
    - Branch A User: ${userBranchA.id} (branch_a@cobil.test)`);

  const pgClient = new Client({
    host: '127.0.0.1',
    port: 54322,
    user: 'postgres',
    password: 'postgres',
    database: 'postgres',
  });

  await pgClient.connect();
  try {
    console.log('Seeding Postgres tables: company, branches, members, permissions, employees...');

    const companyId = 'c0000000-0000-4000-a000-000000000001';
    const taxUnitId = 'f0000000-0000-4000-a000-000000000001';
    const branchAId = 'b0000000-0000-4000-a000-000000000001';
    const branchBId = 'b0000000-0000-4000-a000-000000000002';
    const memberAdminId = 'e1000000-0000-4000-a000-000000000001';
    const memberBranchAId = 'e1000000-0000-4000-a000-000000000002';
    const employeeAdminId = 'd0000000-0000-4000-a000-000000000001';
    const employeeBranchAId = 'd0000000-0000-4000-a000-000000000002';

    // 1. Company
    await pgClient.query(`
      INSERT INTO app.company (id, company_code, legal_name)
      VALUES ($1, 'CO_TEST', '(주)테스트코빌')
      ON CONFLICT (id) DO UPDATE SET legal_name = EXCLUDED.legal_name;
    `, [companyId]);

    // 2. Tax Unit
    await pgClient.query(`
      INSERT INTO app.tax_unit (id, company_id, code, name, business_number)
      VALUES ($1, $2, 'TAX_MAIN', '본점사업장', '111-22-33333')
      ON CONFLICT (id) DO NOTHING;
    `, [taxUnitId, companyId]);

    // 3. Branches (Branch A & Branch B)
    await pgClient.query(`
      INSERT INTO app.branch (id, company_id, tax_unit_id, code, name, status)
      VALUES
        ($1, $2, $3, 'BR_A', '강남지점 (지점 A)', 'ACTIVE'),
        ($4, $2, $3, 'BR_B', '판교지점 (지점 B)', 'ACTIVE')
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, status = EXCLUDED.status;
    `, [branchAId, companyId, taxUnitId, branchBId]);

    // 4. Members
    await pgClient.query(`
      INSERT INTO app.member (id, company_id, auth_user_id, display_name, status)
      VALUES
        ($1, $2, $3, '김전체(본사관리자)', 'ACTIVE'),
        ($4, $2, $5, '이지점(지점A담당자)', 'ACTIVE')
      ON CONFLICT (id) DO UPDATE SET auth_user_id = EXCLUDED.auth_user_id, status = EXCLUDED.status;
    `, [memberAdminId, companyId, userAdmin.id, memberBranchAId, userBranchA.id]);

    // 5. Memberships
    await pgClient.query(`
      INSERT INTO app.membership (id, company_id, member_id, valid_from, status)
      VALUES
        (app.uuidv7(), $1, $2, '2020-01-01', 'ACTIVE'),
        (app.uuidv7(), $1, $3, '2020-01-01', 'ACTIVE')
      ON CONFLICT DO NOTHING;
    `, [companyId, memberAdminId, memberBranchAId]);

    // 6. Permission Grants
    // userAdmin: COMPANY scope
    // userBranchA: BRANCH scope on branchAId
    // 기존 grant 정리 후 새로 등록
    await pgClient.query(`DELETE FROM app.permission_grant WHERE company_id = $1`, [companyId]);
    await pgClient.query(`
      INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from)
      VALUES
        (app.uuidv7(), $1, $2, '*', '*', 'COMPANY', NULL, clock_timestamp() - interval '1 hour'),
        (app.uuidv7(), $1, $3, '*', '*', 'BRANCH', $4, clock_timestamp() - interval '1 hour');
    `, [companyId, memberAdminId, memberBranchAId, branchAId]);

    // 7. Employees (직원 2명)
    await pgClient.query(`
      INSERT INTO app.employee (id, company_id, branch_id, tax_unit_id, employee_no, name, member_id, hired_on, status)
      VALUES
        ($1, $2, $3, $4, 'EMP001', '김전체', $5, '2024-01-01', 'ACTIVE'),
        ($6, $2, $3, $4, 'EMP002', '이지점', $7, '2024-01-01', 'ACTIVE')
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, status = EXCLUDED.status;
    `, [employeeAdminId, companyId, branchAId, taxUnitId, memberAdminId,
        employeeBranchAId, memberBranchAId]);

    console.log('Postgres seeding complete!');

    const seedData = {
      companyId,
      taxUnitId,
      branchAId,
      branchBId,
      userAdmin: {
        id: userAdmin.id,
        email: 'admin@cobil.test',
        password: 'Password123!',
        memberId: memberAdminId,
        employeeId: employeeAdminId,
      },
      userBranchA: {
        id: userBranchA.id,
        email: 'branch_a@cobil.test',
        password: 'Password123!',
        memberId: memberBranchAId,
        employeeId: employeeBranchAId,
      },
    };

    fs.writeFileSync('scripts/spike/seed_data.json', JSON.stringify(seedData, null, 2), 'utf8');
    console.log('Wrote scripts/spike/seed_data.json');
    return seedData;
  } finally {
    await pgClient.end();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
