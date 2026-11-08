-- Schema-scoped defaults cannot remove PostgreSQL's global PUBLIC EXECUTE default.
revoke execute on all functions in schema app from public;
alter default privileges for role postgres revoke execute on functions from public;

-- Pin every current SECURITY DEFINER function, including count_references.
do $$
declare
  routine record;
begin
  for routine in
    select p.oid, p.oid::regprocedure as signature
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.prosecdef
    order by p.oid
  loop
    if routine.oid = 'app.uuidv7()'::regprocedure then
      -- uuidv7 calls the pgcrypto function public.gen_random_bytes.
      execute format('alter function %s set search_path = pg_catalog, app, public',
                     routine.signature);
    else
      execute format('alter function %s set search_path = pg_catalog, app',
                     routine.signature);
    end if;
  end loop;
end;
$$;
