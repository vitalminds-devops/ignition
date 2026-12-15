-- DBA review required. Run after the read-only 18-migration preflight and backup.
-- psql -X -w -v apply_staging=on -f deploy/postgres/remediate-staging.sql
\set ON_ERROR_STOP on
\if :{?apply_staging}
\else
\set apply_staging off
\endif
\if :apply_staging
BEGIN;
SET LOCAL search_path = pg_catalog, public;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE
  object record;
  privilege text;
  actual boolean;
  runtime oid;
  grant_role oid;
BEGIN
  IF current_database() <> 'ignition_staging'
      OR current_setting('server_version_num')::integer / 10000 <> 15
      OR (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database()) <> 'ignition_owner' THEN
    RAISE EXCEPTION 'Expected PostgreSQL 15 ignition_staging owned by ignition_owner';
  END IF;
  IF (SELECT count(*) FROM public._prisma_migrations) <> 18
      OR EXISTS (SELECT FROM public._prisma_migrations WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL)
      OR NOT EXISTS (SELECT FROM public._prisma_migrations
                     WHERE migration_name = '20261203080000_make_driver_license_issue_date_optional')
      OR to_regclass('public.checklists_started_at_id_idx') IS NOT NULL
      OR to_regclass('public.checklists_report_order_idx') IS NOT NULL
      OR NOT EXISTS (SELECT FROM pg_extension WHERE extname = 'btree_gist' AND extnamespace = 'public'::regnamespace) THEN
    RAISE EXCEPTION 'Expected the verified 18-migration baseline and btree_gist in public';
  END IF;

  SELECT oid INTO runtime FROM pg_roles WHERE rolname = 'ignition_app' AND rolcanlogin
    AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls);
  IF runtime IS NULL OR EXISTS (SELECT FROM pg_auth_members WHERE member = runtime) THEN
    RAISE EXCEPTION 'Expected a restricted staging ignition_app login without role memberships';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'vms_app') THEN
    CREATE ROLE vms_app NOLOGIN;
  END IF;
  SELECT oid INTO grant_role FROM pg_roles WHERE rolname = 'vms_app' AND NOT
    (rolcanlogin OR rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls);
  IF grant_role IS NULL OR EXISTS (SELECT FROM pg_auth_members WHERE member = grant_role OR roleid = grant_role) THEN
    RAISE EXCEPTION 'Expected an isolated vms_app NOLOGIN history role';
  END IF;

  GRANT CONNECT ON DATABASE ignition_staging TO ignition_app;
  GRANT USAGE ON SCHEMA public TO ignition_app;
  GRANT USAGE, CREATE ON SCHEMA public TO ignition_owner;
  IF has_database_privilege(runtime, current_database(), 'CREATE') OR has_schema_privilege(runtime, 'public', 'CREATE') THEN
    RAISE EXCEPTION 'Runtime has CREATE through an existing database or schema grant';
  END IF;

  -- Effective ACL must match the historical grants including deliberate exceptions.
  -- Use direct grants so neither environment needs membership in the shared vms_app role.
  FOR object IN SELECT * FROM (VALUES
    ('_prisma_migrations', ARRAY[]::text[]),
    ('users', ARRAY['SELECT','INSERT','UPDATE','DELETE']),
    ('sessions', ARRAY['SELECT','INSERT','UPDATE','DELETE']),
    ('lookup_values', ARRAY['SELECT','INSERT','UPDATE','DELETE']),
    ('system_settings', ARRAY['SELECT','INSERT','UPDATE','DELETE']),
    ('files', ARRAY['SELECT','INSERT','UPDATE','DELETE']),
    ('job_runs', ARRAY['SELECT','INSERT','UPDATE','DELETE']),
    ('audit_logs', ARRAY['SELECT','INSERT']),
    ('vehicles', ARRAY['SELECT','INSERT','UPDATE']),
    ('compliance_periods', ARRAY['SELECT','INSERT','UPDATE']),
    ('drivers', ARRAY['SELECT','INSERT','UPDATE']),
    ('assignments', ARRAY['SELECT','INSERT','UPDATE']),
    ('fuel_entries', ARRAY['SELECT','INSERT','UPDATE']),
    ('idempotency_keys', ARRAY['SELECT','INSERT','UPDATE','DELETE']),
    ('vendors', ARRAY['SELECT','INSERT','UPDATE']),
    ('mechanics', ARRAY['SELECT','INSERT','UPDATE']),
    ('spare_parts', ARRAY['SELECT','INSERT','UPDATE']),
    ('stock_movements', ARRAY['SELECT','INSERT']),
    ('job_orders', ARRAY['SELECT','INSERT','UPDATE']),
    ('document_counters', ARRAY['SELECT','INSERT','UPDATE']),
    ('job_order_materials', ARRAY['SELECT','INSERT','DELETE']),
    ('job_order_events', ARRAY['SELECT','INSERT']),
    ('job_order_receipts', ARRAY['SELECT','INSERT','DELETE']),
    ('checklists', ARRAY['SELECT','INSERT','UPDATE']),
    ('checklist_tools', ARRAY['SELECT','INSERT','DELETE']),
    ('car_washes', ARRAY['SELECT','INSERT','UPDATE'])
  ) AS reviewed(name, grants)
  LOOP
    IF NOT EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname = object.name
       AND relkind = 'r' AND pg_get_userbyid(relowner) IN ('postgres', 'ignition_owner')) THEN
      RAISE EXCEPTION 'Unexpected table identity or owner for public.%', object.name;
    END IF;
    EXECUTE format('ALTER TABLE public.%I OWNER TO ignition_owner', object.name);
    IF cardinality(object.grants) > 0 THEN
      EXECUTE format('GRANT %s ON TABLE public.%I TO ignition_app', array_to_string(object.grants, ', '), object.name);
    END IF;
    FOREACH privilege IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
      actual := has_table_privilege(runtime, format('public.%I', object.name), privilege);
      IF privilege IN ('SELECT','INSERT','UPDATE','REFERENCES') THEN
        actual := actual OR has_any_column_privilege(runtime, format('public.%I', object.name), privilege);
      END IF;
      IF actual <> (privilege = ANY(object.grants)) OR
         has_table_privilege(runtime, format('public.%I', object.name), privilege || ' WITH GRANT OPTION') OR
         (privilege IN ('SELECT','INSERT','UPDATE','REFERENCES') AND
          has_any_column_privilege(runtime, format('public.%I', object.name), privilege || ' WITH GRANT OPTION')) THEN
        RAISE EXCEPTION 'Unexpected effective privilege on public.%: %', object.name, privilege;
      END IF;
    END LOOP;
  END LOOP;

  FOR object IN SELECT * FROM (VALUES ('vendor_code_seq'), ('spare_part_code_seq')) AS reviewed(name) LOOP
    IF NOT EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname = object.name
       AND relkind = 'S' AND pg_get_userbyid(relowner) IN ('postgres', 'ignition_owner')) THEN
      RAISE EXCEPTION 'Unexpected sequence identity or owner for public.%', object.name;
    END IF;
    EXECUTE format('ALTER SEQUENCE public.%I OWNER TO ignition_owner', object.name);
    EXECUTE format('GRANT USAGE ON SEQUENCE public.%I TO ignition_app', object.name);
    FOREACH privilege IN ARRAY ARRAY['SELECT','UPDATE','USAGE WITH GRANT OPTION'] LOOP
      IF has_sequence_privilege(runtime, format('public.%I', object.name), privilege) THEN
        RAISE EXCEPTION 'Unexpected effective sequence privilege on public.%: %', object.name, privilege;
      END IF;
    END LOOP;
  END LOOP;
END $$;
COMMIT;
\else
DO $$ BEGIN RAISE EXCEPTION 'Pass -v apply_staging=on after DBA review'; END $$;
\endif
