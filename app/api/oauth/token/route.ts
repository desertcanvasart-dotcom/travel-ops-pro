// ============================================
// POST /api/oauth/token — codes and refresh tokens for access tokens
// ============================================
// OAuth 2.1 token endpoint for the MCP connector (lib/mcp). Form-encoded (or
// JSON). authorization_code needs the PKCE verifier; refresh_token rotates.
// Rate-limited; never cached.
import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit, getClientIdentifier, rateLimitResponse } from '@/lib/rate-limit'
import { publicOrigin, resourceOk, mcpResource } from '@/lib/mcp/oauth'
import { exchangeCode, getClient, refresh } from '@/lib/mcp/store'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache' }
const oauthError = (error: string, status = 400, description?: string) =>
  NextResponse.json({ error, ...(description ? { error_description: description } : {}) }, { status, headers: NO_STORE })

async function params(request: NextRequest): Promise<Record<string, string>> {
  const type = request.headers.get('content-type') ?? ''
  if (type.includes('application/json')) {
    const j = await request.json().catch(() => ({}))
    return Object.fromEntries(Object.entries(j ?? {}).map(([k, v]) => [k, String(v)]))
  }
  const form = await request.formData().catch(() => null)
  return form ? Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)])) : {}
}

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(getClientIdentifier(request), 'mcpOAuth')
  if (!rate.success) return rateLimitResponse(rate)
  const origin = publicOrigin(request.headers)
  if (!origin) return oauthError('server_error', 503)
  const p = await params(request)
  const client = await getClient(p.client_id ?? '')
  if (!client) return oauthError('invalid_client', 401, 'Unknown client_id.')
  if (!resourceOk(p.resource, origin)) return oauthError('invalid_target', 400, 'This server only issues tokens for its MCP endpoint.')
  const resource = p.resource ? mcpResource(origin) : null

  let result
  if (p.grant_type === 'authorization_code') {
    if (!p.code || !p.redirect_uri) return oauthError('invalid_request', 400, 'code and redirect_uri are required.')
    result = await exchangeCode({ code: p.code, clientId: client.client_id, redirectUri: p.redirect_uri, codeVerifier: p.code_verifier, resource })
  } else if (p.grant_type === 'refresh_token') {
    if (!p.refresh_token) return oauthError('invalid_request', 400, 'refresh_token is required.')
    result = await refresh({ refreshToken: p.refresh_token, clientId: client.client_id })
  } else {
    return oauthError('unsupported_grant_type')
  }
  if (typeof result === 'string') return oauthError(result)
  return NextResponse.json(result, { headers: NO_STORE })
}
