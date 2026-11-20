import { type MigrateUpArgs, type MigrateDownArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`
    CREATE UNIQUE INDEX tours_site_product_identity ON tours(site_id, product_identity) WHERE product_identity IS NOT NULL;
    CREATE UNIQUE INDEX editorial_resources_site_owner ON editorial_resources(site_id, collection, document_id);
    CREATE TABLE route_claims (
      site_id integer NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
      pathname text NOT NULL CHECK (length(pathname) <= 240 AND pathname !~ '--' AND (pathname = '/' OR pathname ~ '^/([a-z0-9][a-z0-9.-]*/)+$')
        AND pathname !~ '(^|/)[.][.]?(/|$)' AND pathname !~ '^/(admin|api|_next|_vercel|robots[.]txt|sitemap[^/]*|favicon[.]ico)(/|$)'),
      collection text NOT NULL CHECK (collection IN ('tours','destinations','experiences','articles','pages')),
      document_id text NOT NULL,
      state text NOT NULL CHECK (state IN ('reserved','published','previous')),
      PRIMARY KEY (site_id, pathname),
      FOREIGN KEY (site_id, collection, document_id) REFERENCES editorial_resources(site_id, collection, document_id) ON DELETE RESTRICT
    );
    CREATE UNIQUE INDEX route_one_published_owner ON route_claims(site_id, collection, document_id) WHERE state = 'published';
    CREATE UNIQUE INDEX route_one_reserved_owner ON route_claims(site_id, collection, document_id) WHERE state = 'reserved';
    CREATE TABLE route_events (
      id bigserial PRIMARY KEY, site_id integer NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
      collection text NOT NULL, document_id text NOT NULL, version_id text NOT NULL,
      old_pathname text, pathname text NOT NULL, actor_id integer NOT NULL, reviewer_id integer NOT NULL,
      reason text, decision text CHECK (decision IN ('replace','redirect-proposal')), note text,
      occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      FOREIGN KEY (collection, document_id, version_id) REFERENCES editorial_revisions(collection, document_id, version_id),
      CHECK (old_pathname IS NULL OR old_pathname = pathname OR (length(trim(reason)) > 0 AND decision IS NOT NULL AND length(trim(note)) > 0))
    );
    CREATE INDEX route_events_owner ON route_events(site_id, collection, document_id, id DESC);
    CREATE TRIGGER immutable_route_events BEFORE UPDATE OR DELETE ON route_events FOR EACH ROW EXECUTE FUNCTION illapa_immutable_evidence();
    CREATE TABLE content_links (
      collection text NOT NULL, document_id text NOT NULL, slot text NOT NULL CHECK (slot IN ('draft','published')),
      target_collection text NOT NULL, target_id text NOT NULL, field_path text NOT NULL,
      PRIMARY KEY (collection, document_id, slot, target_collection, target_id, field_path),
      FOREIGN KEY (collection, document_id) REFERENCES editorial_resources(collection, document_id) ON DELETE RESTRICT,
      FOREIGN KEY (target_collection, target_id) REFERENCES editorial_resources(collection, document_id) ON DELETE RESTRICT
    );
    CREATE INDEX content_links_target ON content_links(target_collection, target_id);
  `)
}

export async function down({ db }: MigrateDownArgs) {
  await assertDisposableDown(db)
  await db.execute(sql`DROP TABLE content_links, route_events, route_claims; DROP INDEX tours_site_product_identity; DROP INDEX editorial_resources_site_owner;`)
}
