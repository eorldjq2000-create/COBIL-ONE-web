// PGR168-DBFIX: Supabase(비슈퍼유저 postgres, pgcrypto 가 extensions 스키마)에서 0001·0002 를 통과시키는 준비 단계.
// 0075 가 끝나면 pgcrypto 는 다시 extensions 로 돌아간다.
export async function prepareCompat(client, { pending, ownerRole = 'cobil_owner' }) {
  const su = (await client.query('select rolsuper from pg_roles where rolname = current_user')).rows[0]?.rolsuper === true;
  if (pending.includes('0002_hardening.sql')) {
    const r = await client.query(`select n.nspname as schema, to_regprocedure('public.gen_random_bytes(integer)') is not null as has_public
      from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pgcrypto'`);
    const row = r.rows[0];
    if (row && row.schema !== 'public' && !row.has_public) {
      await client.query('alter extension pgcrypto set schema public');
    }
  }
  if (!su && pending.includes('0001_init.sql')) {
    const ident = client.escapeIdentifier(ownerRole);
    const exists = (await client.query('select 1 from pg_roles where rolname = $1', [ownerRole])).rowCount === 1;
    if (!exists) await client.query(`create role ${ident} nologin`);
    const m = (await client.query(
      `select pg_has_role(current_user, $1, 'SET') as can_set, pg_has_role(current_user, $1, 'USAGE') as can_use`,
      [ownerRole],
    )).rows[0];
    if (!m.can_set || !m.can_use) await client.query(`grant ${ident} to current_user with inherit true, set true`);
  }
  return { superuser: su };
}
