, ordered AS (
  SELECT *, row_number() OVER (ORDER BY name) AS position FROM expected
), history AS (
  SELECT migration_name AS name, count(*) AS entries,
         bool_and(finished_at IS NOT NULL AND rolled_back_at IS NULL) AS successful,
         min(checksum) AS checksum
  FROM public._prisma_migrations GROUP BY migration_name
), comparison AS (
  SELECT name, checksum, CASE
    WHEN position IS NULL THEN 'unexpected'
    WHEN entries IS NULL THEN 'pending'
    WHEN entries <> 1 OR NOT successful THEN 'failed, duplicate or rolled back'
    WHEN checksum NOT IN (lf, crlf) THEN 'checksum mismatch'
    ELSE 'applied' END AS status,
    COALESCE(CASE WHEN position <= :expected_applied THEN
      entries = 1 AND successful AND checksum IN (lf, crlf)
      ELSE position IS NOT NULL AND entries IS NULL END, false) AS matches_plan
  FROM ordered FULL JOIN history USING (name)
)
SELECT json_agg(comparison ORDER BY name) AS migrations,
       bool_and(matches_plan) AS history_matches FROM comparison
\gset
SELECT * FROM json_to_recordset(:'migrations') AS migration(name text, checksum text, status text, matches_plan boolean);

SELECT current_database(), current_user, current_setting('server_version') AS server_version,
       inet_server_addr(), inet_server_port(), pg_get_userbyid(datdba) AS database_owner,
       datacl, (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()) AS tls
FROM pg_database WHERE datname = current_database();
SELECT nspname, pg_get_userbyid(nspowner) AS owner, nspacl
FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema' ORDER BY 1;
SELECT name, default_version, installed_version, nspname AS extension_schema,
       pg_get_userbyid(extowner) AS extension_owner
FROM pg_available_extensions LEFT JOIN pg_extension ON name = extname
LEFT JOIN pg_namespace ON extnamespace = pg_namespace.oid
WHERE name = 'btree_gist' OR installed_version IS NOT NULL ORDER BY 1;

SELECT rolname, rolcanlogin, rolinherit, rolsuper, rolcreaterole, rolcreatedb, rolreplication, rolbypassrls
FROM pg_roles WHERE rolname IN (:'runtime_role', 'vms_app', 'ignition_owner', current_user) ORDER BY 1;
SELECT member.rolname AS member, parent.rolname AS granted_role,
       pg_has_role(member.oid, parent.oid, 'USAGE') AS inherits_now
FROM pg_roles member CROSS JOIN pg_roles parent
WHERE member.oid <> parent.oid AND pg_has_role(member.oid, parent.oid, 'MEMBER')
  AND (member.rolname IN (:'runtime_role', 'vms_app', 'ignition_owner') OR parent.rolname = 'vms_app')
ORDER BY 1, 2;
SELECT datname, has_database_privilege(r.oid, d.oid, 'CONNECT') AS connect,
       has_database_privilege(r.oid, d.oid, 'CREATE') AS create,
       has_database_privilege(r.oid, d.oid, 'TEMP') AS temp
FROM pg_roles r CROSS JOIN pg_database d
WHERE r.rolname = :'runtime_role' AND datallowconn ORDER BY 1;
SELECT nspname, has_schema_privilege(r.oid, n.oid, 'USAGE') AS usage,
       has_schema_privilege(r.oid, n.oid, 'CREATE') AS create
FROM pg_roles r CROSS JOIN pg_namespace n
WHERE r.rolname = :'runtime_role' AND nspname !~ '^pg_' AND nspname <> 'information_schema' ORDER BY 1;

SELECT nspname AS schema, relname AS relation, relkind, pg_get_userbyid(relowner) AS owner, relacl,
       ARRAY(SELECT p FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) AS p
             WHERE c.relkind <> 'S' AND has_table_privilege(r.oid, c.oid, p)) AS table_grants,
       ARRAY(SELECT p FROM unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) AS p
             WHERE c.relkind <> 'S' AND has_any_column_privilege(r.oid, c.oid, p)) AS column_grants,
       ARRAY(SELECT p FROM unnest(ARRAY['USAGE','SELECT','UPDATE']) AS p
             WHERE c.relkind = 'S' AND has_sequence_privilege(r.oid, c.oid, p)) AS sequence_grants
FROM pg_class c JOIN pg_namespace n ON n.oid = relnamespace
LEFT JOIN pg_roles r ON r.rolname = :'runtime_role'
WHERE relkind IN ('r','p','v','m','f','S') AND nspname !~ '^pg_' AND nspname <> 'information_schema'
ORDER BY 1, 2;
SELECT pg_get_userbyid(defaclrole) AS owner, defaclnamespace::regnamespace AS schema, defaclobjtype, defaclacl
FROM pg_default_acl ORDER BY 1, 2, 3;
\if :history_matches
COMMIT;
\else
DO $$ BEGIN RAISE EXCEPTION 'Migration history differs from the expected prefix'; END $$;
\endif
