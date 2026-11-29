// ============================================
// POST /api/oauth/authorize — the approval page's answer
// ============================================
// Session-authenticated (the middleware's API gate, two-step included): the
// signed-in person allows or cancels. Same-origin form posts only. On allow,
// a connection and a one-time code (lib/mcp/store approve), then back to the
// app's registered redirect address with ?code=…&state=…&iss=….
import { NextRequest, NextResponse } from 'next/server'
import { getCurrentOrgId, getCurrentUserId, getCurrentUserRole } from '@/lib/auth/current-org'
import { publicOrigin, CONNECT_ROLES } from '@/lib/mcp/oauth'
import { checkAuthorizeRequest, errorRedirect, type AuthorizeParams } from '@/lib/mcp/authorize-request'
import { approve } from '@/lib/mcp/store'
import { createServerClient } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const origin = publicOrigin(request.headers)
  if (!origin) return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  // A form on this site only — never a cross-site post.
  const from = request.headers.get('origin')
  if (from && from !== origin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const form = await request.formData().catch(() => null)
  if (!form) return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  const p = Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)])) as AuthorizeParams & { decision?: string }
  const checked = await checkAuthorizeRequest(p, origin)
  if (!checked.ok) {
    return 'redirect' in checked
      ? NextResponse.redirect(checked.redirect, 303)
      : NextResponse.json({ error: checked.showHere }, { status: 400 })
  }
  if (p.decision !== 'allow') return NextResponse.redirect(errorRedirect(checked.redirectUri, 'access_denied', checked.state), 303)

  const [userId, orgId, role] = await Promise.all([getCurrentUserId(), getCurrentOrgId(), getCurrentUserRole()])
  if (!userId || !orgId || !role || !(CONNECT_ROLES as readonly string[]).includes(role)) {
    return NextResponse.redirect(errorRedirect(checked.redirectUri, 'access_denied', checked.state, 'This account may not connect an assistant.'), 303)
  }
  try {
    const code = await approve({
      userId, orgId, client: checked.client, scope: checked.scope,
      redirectUri: checked.redirectUri, codeChallenge: checked.codeChallenge, resource: checked.resource,
    })
    await createServerClient().from('activity_log').insert({
      org_id: orgId, user_id: userId, method: 'MCP', path: '/api/oauth/authorize', action: 'create',
      entity_type: 'mcp/connection', entity_id: null,
      detail: { target: checked.client.client_name ?? 'AI assistant', changes: [{ field: 'connected', from: null, to: checked.scope }] },
    })
    const back = new URL(checked.redirectUri)
    back.searchParams.set('code', code)
    if (checked.state) back.searchParams.set('state', checked.state)
    back.searchParams.set('iss', origin)
    return NextResponse.redirect(back.toString(), 303)
  } catch (e) {
    console.error('[oauth/authorize]', e instanceof Error ? e.message : e)
    return NextResponse.redirect(errorRedirect(checked.redirectUri, 'server_error', checked.state), 303)
  }
}
