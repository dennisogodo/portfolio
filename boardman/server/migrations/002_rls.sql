-- Defence in depth for hosts such as Supabase that expose tables over a public API:
-- row-level security is on everywhere with no policies, so every role except the
-- table owner (the Boardman server) is denied by default.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = current_schema() loop
    execute format('alter table %I enable row level security', t.tablename);
  end loop;
end $$;
