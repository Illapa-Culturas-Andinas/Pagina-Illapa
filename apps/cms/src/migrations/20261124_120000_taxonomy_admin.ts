import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase.ts'

const collections = ['categories', 'tags']

export async function up({ db }: MigrateUpArgs) {
  for (const collection of collections) {
    for (const [table, prefix] of [[collection, ''], [`_${collection}_v`, 'version_']]) {
      const intent = sql.identifier(`enum_${table}_${prefix}index_intent`)
      const slug = sql.identifier(prefix + 'slug')
      const order = sql.identifier(prefix + 'sort_order')
      const image = sql.identifier(prefix + 'image_id')
      await db.execute(sql`
        CREATE TYPE ${intent} AS ENUM ('noindex', 'index');
        ALTER TABLE ${sql.identifier(table)}
          ADD COLUMN ${slug} varchar CHECK (length(${slug}) <= 80 AND ${slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
          ADD COLUMN ${order} numeric CHECK (${order} BETWEEN 0 AND 1000000 AND trunc(${order}) = ${order}),
          ADD COLUMN ${sql.identifier(prefix + 'index_intent')} ${intent},
          ADD COLUMN ${image} integer,
          ADD CONSTRAINT ${sql.identifier(`${table}_${prefix}image_id_media_id_fk`)}
            FOREIGN KEY (${image}) REFERENCES media(id) ON DELETE SET NULL;
        CREATE INDEX ${sql.identifier(`${table}_${prefix ? 'version_version_' : ''}image_idx`)}
          ON ${sql.identifier(table)} (${image});
      `)
    }
  }
  await db.execute(sql`
    CREATE TABLE taxonomy_slug_claims (
      collection text NOT NULL CHECK (collection IN ('categories','tags')),
      site_id integer NOT NULL REFERENCES sites(id),
      document_id text NOT NULL,
      slug varchar(80) NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
      published boolean NOT NULL,
      PRIMARY KEY (collection, site_id, slug),
      FOREIGN KEY (collection, document_id) REFERENCES editorial_resources(collection, document_id)
    );
    CREATE INDEX taxonomy_slug_claim_owner_idx ON taxonomy_slug_claims (collection, document_id);
    ALTER TABLE editorial_events ADD COLUMN previous_slug varchar(80), ADD COLUMN next_slug varchar(80);
  `)
}

export async function down({ db }: MigrateDownArgs) {
  await assertDisposableDown(db)
  await db.execute(sql`
    DROP TABLE taxonomy_slug_claims;
    ALTER TABLE editorial_events DROP COLUMN previous_slug, DROP COLUMN next_slug;
  `)
  for (const collection of collections) {
    for (const [table, prefix] of [[collection, ''], [`_${collection}_v`, 'version_']]) {
      const columns = ['slug', 'sort_order', 'index_intent', 'image_id'].map(column => sql`DROP COLUMN ${sql.identifier(prefix + column)}`)
      await db.execute(sql`ALTER TABLE ${sql.identifier(table)} ${sql.join(columns, sql`, `)};
        DROP TYPE ${sql.identifier(`enum_${table}_${prefix}index_intent`)};`)
    }
  }
}
