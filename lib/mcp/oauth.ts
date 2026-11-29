// ============================================
// OAuth 2.1 for the MCP connector — the pieces with no database in them
// ============================================
// A person connects their own AI assistant (Claude's "custom connector") to
// this system: the assistant registers itself (RFC 7591), sends the person
// here to sign in with their ordinary login and approve an access level, and
// receives a short-lived token tied to that person, that company and that
// level. The MCP endpoint (/api/mcp) accepts only such tokens. MCP spec
// 2025-06-18 "Authorization": PKCE S256 required, the `resource` (RFC 8707)
// names this server, tokens are checked for that audience.
//
// Tokens are random 32-byte strings; the database keeps only their SHA-256.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

/** Access levels a person can grant. Only 'read' exists today (owner,
 *  2026-11-29: "start with read only, widen step by step"). */
export const SCOPES = ['read'] as const
export type Scope = (typeof SCOPES)[number]
export const DEFAULT_SCOPE: Scope = 'read'

/** Roles that may connect an assistant at all. */
export const CONNECT_ROLES = ['owner', 'admin', 'manager'] as const

export const ACCESS_TOKEN_SECONDS = 60 * 60
export const REFRESH_TOKEN_SECONDS = 30 * 24 * 60 * 60
export const CODE_SECONDS = 10 * 60

export const newToken = (): string => randomBytes(32).toString('base64url')
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')

/** PKCE S256: BASE64URL(SHA256(verifier)) === challenge. Constant time. */
export function pkceMatches(verifier: unknown, challenge: string): boolean {
  if (typeof verifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false
  const computed = createHash('sha256').update(verifier).digest('base64url')
  const a = Buffer.from(computed)
  const b = Buffer.from(challenge)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** The site's public origin, https only: NEXT_PUBLIC_APP_URL, else the
 *  forwarded host the reverse proxy saw. Null when neither is https. */
export function publicOrigin(headers: Headers, env: Record<string, string | undefined> = process.env): string | null {
  const configured = env.NEXT_PUBLIC_APP_URL?.trim()
  if (configured) {
    try {
      const u = new URL(configured)
      if (u.protocol === 'https:') return u.origin
    } catch { /* fall through */ }
  }
  const proto = headers.get('x-forwarded-proto')?.split(',')[0].trim()
  const host = (headers.get('x-forwarded-host') ?? headers.get('host'))?.split(',')[0].trim()
  if (proto === 'https' && host && /^[a-z0-9.-]+(:\d+)?$/i.test(host)) return `https://${host.toLowerCase()}`
  // Local development: plain http on localhost only.
  if (host && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return `http://${host}`
  return null
}

/** The MCP server's own address — the `resource` tokens are issued for. */
export const mcpResource = (origin: string) => `${origin}/api/mcp`

/** A redirect URI a client may register: https, or http on localhost (the
 *  spec's rule). No fragments. */
export function acceptableRedirectUri(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 500) return false
  try {
    const u = new URL(v)
    if (u.hash) return false
    if (u.protocol === 'https:') return true
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')
  } catch {
    return false
  }
}

/** The scope a request asks for, reduced to the levels that exist. */
export function grantedScope(requested: unknown): Scope {
  const asked = typeof requested === 'string' ? requested.split(/\s+/) : []
  return (SCOPES.find(s => asked.includes(s)) ?? DEFAULT_SCOPE)
}

/** A `resource` the client named must be this server (or be absent). */
export function resourceOk(resource: unknown, origin: string): boolean {
  if (resource === undefined || resource === null || resource === '') return true
  if (typeof resource !== 'string') return false
  const want = mcpResource(origin)
  return resource.replace(/\/+$/, '') === want || resource.replace(/\/+$/, '') === origin
}

/** RFC 8414 authorization server metadata. */
export function authorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [...SCOPES],
  }
}

/** RFC 9728 protected resource metadata for /api/mcp. */
export function protectedResourceMetadata(origin: string) {
  return {
    resource: mcpResource(origin),
    authorization_servers: [origin],
    scopes_supported: [...SCOPES],
    bearer_methods_supported: ['header'],
    resource_name: 'Travel operations (read only)',
  }
}

/** The 401 that sends a client to the metadata (RFC 9728 §5.1). */
export function unauthorizedHeader(origin: string, error?: 'invalid_token'): string {
  return `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"${error ? `, error="${error}"` : ''}`
}
