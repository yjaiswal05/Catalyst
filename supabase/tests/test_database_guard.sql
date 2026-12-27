do $guard$
begin
  if pg_catalog.left(pg_catalog.current_database(), 14) <> 'catalyst_test_'
    or current_user <> 'postgres'
    or session_user <> 'postgres'
    or pg_catalog.current_setting('application_name', true) is distinct from 'catalyst-sql-test-runner'
    or pg_catalog.inet_server_addr() is not null
    or pg_catalog.current_setting('server_version_num')::integer / 10000 <> 17 then
    raise exception 'Refusing SQL tests outside the disposable local PostgreSQL 17 test harness.';
  end if;
end;
$guard$;
