-- Run as ignition_app against the disposable remediation fixture via TCP.
\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
  entry uuid := gen_random_uuid();
BEGIN
  IF inet_server_addr() IS DISTINCT FROM inet '127.0.0.1' OR inet_server_port() <> 55497
      OR current_database() <> 'ignition_staging' OR current_user <> 'ignition_app'
      OR NOT EXISTS (SELECT FROM public.users WHERE username = 'scratch-admin' AND password_hash = 'fake-hash') THEN
    RAISE EXCEPTION 'Expected the loopback staging rehearsal fixture and its preserved synthetic user';
  END IF;

  INSERT INTO public.audit_logs (id, action, entity_type, updated_at)
  VALUES (entry, 'test.staging', 'Example', now());
  IF NOT EXISTS (SELECT FROM public.audit_logs WHERE id = entry) THEN
    RAISE EXCEPTION 'Runtime could not read its audit entry';
  END IF;
  BEGIN
    UPDATE public.audit_logs SET action = 'test.modified' WHERE id = entry;
    RAISE EXCEPTION 'Runtime was able to UPDATE audit_logs';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM public.audit_logs WHERE id = entry;
    RAISE EXCEPTION 'Runtime was able to DELETE audit_logs';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF has_table_privilege(current_user, 'public.audit_logs', 'TRUNCATE')
      OR has_table_privilege(current_user, 'public._prisma_migrations', 'SELECT')
      OR has_schema_privilege(current_user, 'public', 'CREATE')
      OR NOT has_sequence_privilege(current_user, 'public.vendor_code_seq', 'USAGE')
      OR NOT has_sequence_privilege(current_user, 'public.spare_part_code_seq', 'USAGE') THEN
    RAISE EXCEPTION 'Unexpected runtime access to audit, history, schema, or sequences';
  END IF;
END $$;
ROLLBACK;
