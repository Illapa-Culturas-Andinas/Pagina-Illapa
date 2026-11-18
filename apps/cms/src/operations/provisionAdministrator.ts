import type { Payload } from 'payload'
import { trustedProvisioning } from '../access/provisioning'

// Trusted server/CLI operation. Never register this as a REST endpoint.
export async function provisionAdministrator(payload: Payload, email: string, password: string) {
  if (!email || password.length < 20) throw new Error('Email and a password of at least 20 characters are required')
  const connection = await payload.db.pool.connect()
  try {
    // Dedicated session lock serializes competing CLI processes without holding
    // a Payload transaction open across password hashing.
    await connection.query('SELECT pg_advisory_lock(81735008)')
    const existing = await payload.count({ collection: 'users', overrideAccess: true })
    if (existing.totalDocs !== 0) throw new Error('Provisioning requires an empty users collection')
    return await payload.create({ collection: 'users', overrideAccess: true, context: { [trustedProvisioning]: true }, data: { email, password, role: 'administrator' } })
  } finally {
    try {
      await connection.query('SELECT pg_advisory_unlock(81735008)')
    } finally {
      connection.release()
    }
  }
}
