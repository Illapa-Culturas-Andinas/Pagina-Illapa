-- Run against the newly restored disposable database. An explicit test ID
-- avoids advancing the restored sequence while checking an expected rejection.
DO $test$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid='route_events'::regclass AND conname='route_events_change_evidence_check' AND convalidated) THEN
    RAISE EXCEPTION 'B1 restore did not retain the validated URL-change CHECK';
  END IF;
  BEGIN
    INSERT INTO route_events(id,site_id,collection,document_id,version_id,old_pathname,pathname,actor_id,reviewer_id,reason,decision,note)
    SELECT -1,site_id,collection,document_id,version_id,'/restore-before/','/restore-after/',actor_id,reviewer_id,NULL,'replace','impact'
    FROM route_events LIMIT 1;
    RAISE EXCEPTION 'B1 restored constraint accepted missing URL-change evidence';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'B1 restore: missing URL-change evidence correctly rejected (23514)';
  END;
END $test$;
