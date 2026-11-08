import pg from 'pg';
import { migrate } from '../db/migrate.mjs';

const { Client } = pg;

async function prepareDatabase() {
  const adminClient = new Client({
    host: '127.0.0.1',
    port: 54322,
    user: 'supabase_admin',
    password: 'postgres',
    database: 'postgres',
  });
  await adminClient.connect();
  try {
    // 1. postgres 롤에 슈퍼유저 권한 부여
    await adminClient.query('ALTER ROLE postgres SUPERUSER');
    console.log('Confirmed postgres has superuser role.');

    // 2. Supabase 기본 pgcrypto가 extensions 스키마에 있으므로 public.gen_random_bytes 호환 함수 생성
    await adminClient.query(`
      CREATE OR REPLACE FUNCTION public.gen_random_bytes(integer)
      RETURNS bytea
      LANGUAGE sql
      SECURITY DEFINER
      AS $$ SELECT extensions.gen_random_bytes($1); $$;
    `);
    console.log('Created public.gen_random_bytes compatibility wrapper.');
  } finally {
    await adminClient.end();
  }
}

async function main() {
  const pgConfig = {
    host: '127.0.0.1',
    port: 54322,
    user: 'postgres',
    password: 'postgres',
    database: 'postgres',
  };

  console.log('Preparing database on local Supabase...');
  await prepareDatabase();

  console.log('Running migrations 0001~latest on local Supabase Postgres...');
  const result = await migrate({
    database: 'postgres',
    pgConfig,
    skipClusterLock: true,
  });
  console.log(`Migration successful! Applied ${result.appliedCount} migrations.`);
  if (result.applied.length > 0) {
    console.log('Applied migrations:', result.applied);
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
