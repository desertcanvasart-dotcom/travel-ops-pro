// ============================================
// POST /api/oauth/register — an AI assistant's connector registers itself
// ============================================
// RFC 7591 dynamic client registration, as MCP clients expect (lib/mcp).
// Public clients only (PKCE, no secret). The redirect URIs it registers are
// the ONLY ones a sign-in will ever send a code to. Rate-limited.
import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit, getClientIdentifier, rateLimitResponse } from '@/lib/rate-limit'
import { acceptableRedirectUri } from '@/lib/mcp/oauth'
import { registerClient } from '@/lib/mcp/store'

export const dynamic = 'force-dynamic'

const bad = (description: string) =>
  NextResponse.json({ error: 'invalid_client_metadata', error_description: description }, { status: 400 })

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(getClientIdentifier(request), 'mcpOAuth')
  if (!rate.success) return rateLimitResponse(rate)
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return bad('A JSON body is required.')
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : []
  if (uris.length === 0 || uris.length > 5 || !uris.every(acceptableRedirectUri)) {
    return NextResponse.json({ error: 'invalid_redirect_uri', error_description: 'redirect_uris must be 1–5 https (or localhost) addresses.' }, { status: 400 })
  }
  const method = body.token_endpoint_auth_method ?? 'none'
  if (method !== 'none') return bad('Only public clients (token_endpoint_auth_method "none", with PKCE) are supported.')
  const name = typeof body.client_name === 'string' ? body.client_name.trim().slice(0, 100) || null : null
  try {
    const client = await registerClient(name, uris)
    return NextResponse.json({
      client_id: client.client_id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: client.client_name ?? undefined,
      redirect_uris: client.redirect_uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }, { status: 201 })
  } catch (e) {
    console.error('[oauth/register]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'server_error' }, { status: 500 })
  }
}
