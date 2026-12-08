-- Run as illapa_app on a freshly installed CMS, after admin:provision and
-- before editorial use. The result contains counts and an internal id only.
BEGIN READ ONLY;

DO $verify$
DECLARE
  relation text;
  populated boolean;
BEGIN
  IF current_user <> 'illapa_app' OR session_user <> 'illapa_app'
     OR current_database() <> 'illapa_cms'
     OR NOT EXISTS (SELECT 1 FROM pg_database
                    WHERE datname = current_database() AND datdba = 'illapa_owner'::regrole)
     OR pg_has_role(current_user, 'illapa_owner', 'MEMBER')
     OR has_database_privilege(current_database(), 'CREATE,TEMP')
     OR has_schema_privilege('public', 'CREATE')
     OR has_schema_privilege('illapa_vault', 'USAGE')
     OR has_table_privilege('public.authorization_events', 'INSERT,UPDATE,DELETE,TRUNCATE')
     OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user
                AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN
    RAISE EXCEPTION 'Unexpected CMS database or runtime privileges';
  END IF;

  FOREACH relation IN ARRAY ARRAY[
    'sites', 'site_memberships', 'global_grants', 'editorial_policies', 'editorial_policy_managers',
    'pages', 'categories', 'tags', 'tours', 'articles', 'destinations', 'experiences',
    'templates', 'template_events', 'template_publications', 'media', 'media_events',
    'site_settings', 'site_settings_main_navigation', 'site_settings_footer_navigation',
    'declarative_definitions', 'declarative_entries', 'declarative_exposures',
    'editorial_events', 'route_events', 'membership_events'
  ] LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I)', relation) INTO populated;
    IF populated THEN
      RAISE EXCEPTION 'Unexpected data in %', relation;
    END IF;
  END LOOP;

  IF (SELECT count(*) FROM public.users) <> 1
     OR NOT EXISTS (SELECT 1 FROM public.users WHERE role = 'administrator')
     OR (SELECT array_agg(preset ORDER BY preset) FROM public.authorization_roles)
        IS DISTINCT FROM ARRAY['editor', 'publisher', 'reviewer']
     OR NOT EXISTS (SELECT 1 FROM public.authorization_capability_catalog)
     OR NOT EXISTS (SELECT 1 FROM public.payload_migrations) THEN
    RAISE EXCEPTION 'Expected one administrator, three built-in presets, capabilities and migrations';
  END IF;

  IF (SELECT count(*) FROM public.authorization_events
      WHERE entity = 'users' AND operation = 'INSERT' AND actor_id IS NULL AND before_data IS NULL
        AND after_data->>'role' = 'administrator'
        AND after_data->>'id' = (SELECT id::text FROM public.users)) <> 1
     OR EXISTS (SELECT 1 FROM public.authorization_events WHERE entity <> 'users') THEN
    RAISE EXCEPTION 'Unexpected initialization audit evidence';
  END IF;
END
$verify$;

SELECT current_database() AS database, current_user AS runtime,
       (SELECT count(*) FROM public.payload_migrations) AS migrations,
       (SELECT count(*) FROM public.authorization_capability_catalog) AS capabilities,
       (SELECT count(*) FROM public.authorization_roles) AS presets,
       (SELECT id FROM public.users) AS administrator_id,
       (SELECT count(*) FROM public.authorization_events WHERE entity = 'users' AND operation = 'INSERT') AS account_creations;
COMMIT;
