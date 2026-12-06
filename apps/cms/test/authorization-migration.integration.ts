import assert from 'node:assert/strict'
import { sql } from '@payloadcms/db-postgres'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import * as roles from '../src/migrations/20261205_110000_ter45_roles'
import * as publication from '../src/migrations/20261205_110100_ter44_capability_publication'
import * as userAuthority from '../src/migrations/20261205_110200_ter45_user_authority'
import { assertDisposableDown } from '../src/operations/disposableDatabase'

const url = new URL(process.env.DATABASE_URL ?? '')
assert.equal(url.username, 'illapa_owner')
assert.match(url.pathname, /^\/illapa_disposable_[a-f0-9]{32}$/)
const payload = await getPayload({ config })

try {
  const rollback = new Error('Discard migration rehearsal fixture')
  await payload.db.drizzle.transaction(async db => {
    const args = { db, payload, req: {} as never }
    await assertDisposableDown(db)
    await userAuthority.down(args)
    await publication.down({ db, payload, req: {} as never })
    await roles.down({ db, payload, req: {} as never })
    await db.execute(sql`
      INSERT INTO users (id, email, role) VALUES (901, 'migration-root@example.test', 'administrator'),
        (902, 'migration-one@example.test', 'member'), (903, 'migration-two@example.test', 'member');
      INSERT INTO sites (id, site_id, name, primary_locale, status)
        VALUES (901, 'migration-es', 'Migración ES', 'es', 'active'), (902, 'migration-pt', 'Migración PT', 'pt', 'draft');
      SELECT set_config('illapa.actor', '901', true);
      INSERT INTO site_memberships(user_id, site_id, role, updated_at, created_at) VALUES
        (902, 901, 'editor', now(), now()), (902, 902, 'publisher', now(), now()), (903, 901, 'reviewer', now(), now());
    `)
    const membershipRows = () => db.execute(sql`SELECT id, user_id, site_id, role::text, updated_at, created_at FROM site_memberships ORDER BY id`)
    const events = () => db.execute(sql`SELECT id, actor_id, user_id, site_id, operation, role FROM membership_events ORDER BY id`)
    const original = (await membershipRows()).rows
    const audit = (await events()).rows
    assert.equal(original.length, 3)
    await roles.up({ db, payload, req: {} as never })
    await publication.up({ db, payload, req: {} as never })
    const converted = (await db.execute(sql`SELECT m.id, r.preset AS role FROM site_memberships m
      JOIN authorization_roles r ON r.id = m.authorization_role_id AND r.scope = 'site' ORDER BY m.id`)).rows
    assert.deepEqual(converted, original.map(row => ({ id: row.id, role: row.role })))
    assert.deepEqual((await membershipRows()).rows, original)
    assert.deepEqual((await events()).rows, audit)

    await publication.down({ db, payload, req: {} as never })
    await roles.down({ db, payload, req: {} as never })
    assert.deepEqual((await membershipRows()).rows, original)
    assert.deepEqual((await events()).rows, audit)
    await roles.up({ db, payload, req: {} as never })
    await publication.up({ db, payload, req: {} as never })
    assert.deepEqual((await membershipRows()).rows, original)
    await userAuthority.up(args)
    await db.execute(sql`UPDATE users SET email = 'migration-updated@example.test' WHERE id = 902`)
    const accountAudit = () => db.execute(sql`SELECT actor_id, before_data, after_data FROM authorization_events WHERE entity = 'users'`)
    const auditBeforeDown = (await accountAudit()).rows
    assert.equal(auditBeforeDown.length, 1)
    assert.equal(auditBeforeDown[0]?.actor_id, 901)
    await assert.rejects(db.transaction(async fixture => {
      await fixture.execute(sql`DELETE FROM authorization_events WHERE entity = 'users'`)
    }), error => error instanceof Error && error.cause instanceof Error && /immutable/.test(error.cause.message))
    await userAuthority.down(args)
    assert.deepEqual((await accountAudit()).rows, auditBeforeDown)
    await userAuthority.up(args)
    await db.execute(sql`UPDATE users SET email = 'migration-reapplied@example.test' WHERE id = 902`)
    assert.equal((await accountAudit()).rows.length, 2)
    throw rollback
  }).catch(error => { if (error !== rollback) throw error })
  console.log('TER-45/44: preserva membresías históricas y auditoría de cuentas en up, down y segundo up')
} finally {
  await payload.destroy()
}
