import type { CollectionConfig } from 'payload'

// Bootstrap auth only. Role matrix, two-person approval, and least-privilege
// permissions MUST be implemented and tested before inviting editors.
export const Users: CollectionConfig = {
  slug: 'users',
  auth: true,
  admin: { useAsTitle: 'email' },
  fields: [],
}
