import { redirect } from 'next/navigation'

// Private CMS instance. Public website is apps/web.
export default function Page() {
  redirect('/admin')
}
