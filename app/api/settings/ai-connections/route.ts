// ============================================
// /api/settings/ai-connections — the AI assistants connected to the company
// ============================================
// GET     managers: every MCP connection in the company (lib/mcp): who
//         connected which app, at what access, when, last used; disconnected
//         ones from the last 30 days too.
// DELETE  managers: ?id= — disconnect: the connection and every token it
//         issued end at once; the assistant must sign in again.
import { NextRequest, NextResponse } from 'next/server'
import { getCurrentOrgId, getCurrentUserId, noOrgResponse, requireRole } from '@/lib/auth/current-org'
import { createServerClient } from '@/lib/supabase-server'
import { revokeConnection } from '@/lib/mcp/store'

export const dynamic = 'force-dynamic'

export async function GET() {
  const denied = await requireRole(['admin', 'manager'])
  if (denied) return denied
  const orgId = await getCurrentOrgId()
  if (!orgId) return noOrgResponse()
  const db = createServerClient()
  const since = new Date(Date.now() - 30 * 86400_000).toISOString()
  const { data, error } = await db.from('mcp_connections')
    .select('id, user_id, client_name, scope, created_at, last_used_at, revoked_at')
    .eq('org_id', orgId)
    .or(`revoked_at.is.null,revoked_at.gte.${since}`)
    .order('created_at', { ascending: false })
  if (error) {
    const missing = error.code === '42P01' || /mcp_connections/.test(error.message ?? '')
    return NextResponse.json({ success: false, pending: missing, error: missing ? 'Not set up yet' : 'Could not load' }, { status: missing ? 200 : 500 })
  }
  const ids = [...new Set((data ?? []).map(c => c.user_id))]
  const { data: people } = ids.length ? await db.from('user_profiles').select('id, full_name, email').in('id', ids) : { data: [] }
  const who = new Map((people ?? []).map(p => [p.id, p.full_name || p.email]))
  return NextResponse.json({
    success: true,
    connections: (data ?? []).map(c => ({
      id: c.id, person: who.get(c.user_id) ?? null, app: c.client_name, access: c.scope,
      connectedAt: c.created_at, lastUsedAt: c.last_used_at, disconnectedAt: c.revoked_at,
    })),
  })
}

export async function DELETE(request: NextRequest) {
  const denied = await requireRole(['admin', 'manager'])
  if (denied) return denied
  const orgId = await getCurrentOrgId()
  if (!orgId) return noOrgResponse()
  const id = request.nextUrl.searchParams.get('id') ?? ''
  const db = createServerClient()
  const { data: conn } = await db.from('mcp_connections').select('id, client_name').eq('id', id).eq('org_id', orgId).maybeSingle()
  if (!conn) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 })
  await revokeConnection(conn.id)
  const userId = await getCurrentUserId()
  if (userId) {
    await db.from('activity_log').insert({
      org_id: orgId, user_id: userId, method: 'DELETE', path: `/api/settings/ai-connections?id=${conn.id}`, action: 'delete',
      entity_type: 'mcp/connection', entity_id: conn.id,
      detail: { target: conn.client_name ?? 'AI assistant', changes: [{ field: 'connected', from: 'yes', to: 'no' }] },
    })
  }
  return NextResponse.json({ success: true })
}
