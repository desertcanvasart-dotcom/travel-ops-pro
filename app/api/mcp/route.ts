// ============================================
// /api/mcp — the system as an MCP server for a connected AI assistant
// ============================================
// Streamable HTTP, stateless: each POST carries one JSON-RPC message and gets
// one JSON answer (lib/mcp/server). Every request needs a Bearer token issued
// by this system's OAuth (lib/mcp/oauth, /oauth/authorize) for THIS resource;
// without one the answer is 401 pointing at the metadata, as the MCP spec
// requires. READ ONLY. Every tool call is written to the activity log as the
// person who connected the assistant. GET (an SSE stream) is not offered.
import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { mcpResource, publicOrigin, unauthorizedHeader } from '@/lib/mcp/oauth'
import { callerForToken } from '@/lib/mcp/store'
import { handleMessage, type JsonRpcMessage } from '@/lib/mcp/server'
import { createServerClient } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

const MAX_BODY = 64 * 1024

/** Arguments as the log keeps them: short strings and numbers only. */
function logArgs(args: Record<string, unknown>) {
  return Object.entries(args)
    .filter(([, v]) => typeof v === 'string' || typeof v === 'number')
    .slice(0, 6)
    .map(([k, v]) => `${k}=${String(v).slice(0, 40)}`)
    .join(' ')
}

export async function POST(request: NextRequest) {
  const origin = publicOrigin(request.headers)
  if (!origin) return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  const resource = mcpResource(origin)

  const auth = request.headers.get('authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  if (!token) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: { 'WWW-Authenticate': unauthorizedHeader(origin) } })
  }
  const caller = await callerForToken(token, resource)
  if (!caller) {
    return NextResponse.json({ error: 'invalid_token' }, { status: 401, headers: { 'WWW-Authenticate': unauthorizedHeader(origin, 'invalid_token') } })
  }
  const rate = checkRateLimit(`mcp:${caller.connectionId}`, 'mcp')
  if (!rate.success) return rateLimitResponse(rate)

  const version = request.headers.get('mcp-protocol-version')
  if (version && !['2025-06-18', '2025-03-26'].includes(version)) {
    return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: `Unsupported MCP-Protocol-Version: ${version}` } }, { status: 400 })
  }

  const raw = await request.text()
  if (raw.length > MAX_BODY) return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request too large' } }, { status: 413 })
  let msg: JsonRpcMessage
  try { msg = JSON.parse(raw) } catch {
    return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400 })
  }
  if (Array.isArray(msg)) {
    return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Batches are not supported' } }, { status: 400 })
  }

  const db = createServerClient()
  const reply = await handleMessage(msg, { db, caller }, async (name, args, outcome) => {
    const { error } = await db.from('activity_log').insert({
      org_id: caller.orgId,
      user_id: caller.userId,
      method: 'MCP',
      path: `/api/mcp ${name}${logArgs(args) ? ` ${logArgs(args)}` : ''}`.slice(0, 300),
      action: outcome.ok ? 'read' : 'error',
      entity_type: `mcp/${name}`,
      entity_id: null,
      user_agent: (caller.clientName ?? 'AI assistant').slice(0, 200),
      detail: {
        target: caller.clientName ?? 'AI assistant',
        changes: [{ field: 'tool', from: null, to: name }, ...(outcome.record ? [{ field: 'record', from: null, to: outcome.record }] : []), ...(outcome.error ? [{ field: 'error', from: null, to: outcome.error }] : [])],
      },
    })
    if (error) console.error('[mcp] activity log insert failed:', error.message)
  })
  if (reply.status === 202) return new NextResponse(null, { status: 202 })
  return NextResponse.json(reply.body, { headers: { 'Cache-Control': 'no-store' } })
}

// No server-initiated stream is offered (spec: 405 when GET has no SSE).
export function GET() {
  return new NextResponse(null, { status: 405, headers: { Allow: 'POST' } })
}

export function DELETE() {
  return new NextResponse(null, { status: 405, headers: { Allow: 'POST' } })
}
