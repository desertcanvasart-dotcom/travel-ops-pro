// ============================================
// /oauth/authorize — a person approves an AI assistant's access
// ============================================
// The page an assistant's connector (Claude's custom connector) sends the
// person to. They are signed in first (the middleware brings them back here
// after login and two-step), then see WHICH app asks for WHAT access to
// WHICH company, as who — and allow or cancel. Read only today (lib/mcp).
import Link from 'next/link'
import { headers } from 'next/headers'
import { ShieldCheck, ShieldAlert } from 'lucide-react'
import { createServerClient } from '@/lib/supabase-server'
import { getCurrentOrgId, getCurrentUserId, getCurrentUserRole } from '@/lib/auth/current-org'
import { publicOrigin, CONNECT_ROLES } from '@/lib/mcp/oauth'
import { checkAuthorizeRequest, type AuthorizeParams } from '@/lib/mcp/authorize-request'

export const dynamic = 'force-dynamic'

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#F7F7F4] flex items-center justify-center px-4 py-10">
      <div className="max-w-lg w-full bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-8">{children}</div>
    </div>
  )
}

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams
  const p = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])) as AuthorizeParams
  const origin = publicOrigin(await headers())
  if (!origin) return <Card><p className="text-sm text-red-700">This system has no public address configured.</p></Card>

  const checked = await checkAuthorizeRequest(p, origin)
  if (!checked.ok) {
    if ('redirect' in checked) {
      return (
        <Card>
          <p className="text-sm text-gray-700 mb-4">The app&apos;s request could not be accepted.</p>
          <a href={checked.redirect} className="text-sm text-[#647C47] underline">Return to the app</a>
        </Card>
      )
    }
    return (
      <Card>
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-6 h-6 text-red-600 shrink-0" />
          <div><h1 className="text-lg font-semibold text-gray-900">Cannot connect this app</h1><p className="text-sm text-gray-700 mt-1">{checked.showHere}</p></div>
        </div>
      </Card>
    )
  }

  const [userId, orgId, role] = await Promise.all([getCurrentUserId(), getCurrentOrgId(), getCurrentUserRole()])
  const db = createServerClient()
  const [{ data: org }, { data: profile }] = await Promise.all([
    orgId ? db.from('organizations').select('name').eq('id', orgId).maybeSingle() : Promise.resolve({ data: null }),
    userId ? db.from('user_profiles').select('email, full_name').eq('id', userId).maybeSingle() : Promise.resolve({ data: null }),
  ])
  const allowed = role !== null && (CONNECT_ROLES as readonly string[]).includes(role)
  const appName = checked.client.client_name || 'An AI assistant'
  const hidden = Object.entries(p).filter(([, v]) => typeof v === 'string') as [string, string][]

  return (
    <Card>
      <div className="flex items-start gap-3 mb-5">
        <div className="w-11 h-11 rounded-xl bg-[#647C47]/10 flex items-center justify-center shrink-0"><ShieldCheck className="w-6 h-6 text-[#647C47]" /></div>
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Connect {appName}</h1>
          <p className="text-sm text-gray-600 mt-0.5">to <strong>{(org as { name?: string } | null)?.name ?? 'your company'}</strong> as {(profile as { email?: string } | null)?.email ?? 'you'}</p>
        </div>
      </div>

      {!allowed ? (
        <p className="text-sm text-red-700 bg-red-50 rounded-lg p-3">Only the company&apos;s owner, administrators and managers can connect an AI assistant.</p>
      ) : (
        <>
          <div className="rounded-xl border border-gray-200 p-4 mb-5 text-sm text-gray-800 space-y-2">
            <p className="font-semibold">Access: read only</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700">
              <li>Read bookings, travellers, payments and trip days</li>
              <li>Read departures and seats, quotes, clients and tasks</li>
            </ul>
            <p className="font-semibold pt-1">It cannot</p>
            <ul className="list-disc list-inside space-y-1 text-gray-700">
              <li>change, delete or send anything</li>
              <li>see passport numbers or medical notes</li>
            </ul>
            <p className="text-xs text-gray-500 pt-1">Every request it makes is recorded in Settings → Activity log. You can disconnect it at any time in Settings → AI connections.</p>
          </div>
          <form method="post" action="/api/oauth/authorize" className="flex flex-col-reverse sm:flex-row gap-3 sm:justify-end">
            {hidden.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <button type="submit" name="decision" value="deny" className="px-5 py-2.5 text-sm font-medium border border-gray-300 rounded-lg hover:bg-gray-50">Cancel</button>
            <button type="submit" name="decision" value="allow" className="px-5 py-2.5 text-sm font-semibold text-white bg-[#647C47] rounded-lg hover:bg-[#4a5c35]">Allow read-only access</button>
          </form>
        </>
      )}
      <p className="text-xs text-gray-400 mt-6 text-center"><Link href="/dashboard" className="underline">Back to the dashboard</Link></p>
    </Card>
  )
}
