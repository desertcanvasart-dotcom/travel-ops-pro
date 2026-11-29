// ============================================
// The MCP connector's OAuth records — registration, codes, tokens
// ============================================
// Service role (the tables are closed to browsers). Every token check also
// re-checks the PERSON: still a member of that company with a role that may
// connect, and an active account — so removing someone, lowering their role
// or deactivating them stops their assistant on its next call, without
// waiting for the token to expire.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import {
  ACCESS_TOKEN_SECONDS, CODE_SECONDS, CONNECT_ROLES, REFRESH_TOKEN_SECONDS,
  hashToken, newToken, pkceMatches, type Scope,
} from '@/lib/mcp/oauth'

let _db: SupabaseClient | null = null
const db = () => (_db ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } }))

/** Test hook: run the store against another client (an in-memory fake). */
export function __setStoreDbForTests(client: unknown) { _db = client as SupabaseClient | null }

const inSeconds = (s: number) => new Date(Date.now() + s * 1000).toISOString()

export interface OAuthClient { client_id: string; client_name: string | null; redirect_uris: string[] }

export async function registerClient(name: string | null, redirectUris: string[]): Promise<OAuthClient> {
  const client = { client_id: `mcp_${newToken()}`, client_name: name, redirect_uris: redirectUris }
  const { error } = await db().from('mcp_oauth_clients').insert(client)
  if (error) throw new Error(error.message)
  return client
}

export async function getClient(clientId: string): Promise<OAuthClient | null> {
  if (!clientId || clientId.length > 200) return null
  const { data } = await db().from('mcp_oauth_clients').select('client_id, client_name, redirect_uris').eq('client_id', clientId).maybeSingle()
  return (data as OAuthClient | null) ?? null
}

/** The person's role in the company, or null when not a member or inactive. */
export async function connectableRole(userId: string, orgId: string): Promise<string | null> {
  const [{ data: m }, { data: p }] = await Promise.all([
    db().from('organization_members').select('role').eq('user_id', userId).eq('org_id', orgId).maybeSingle(),
    db().from('user_profiles').select('is_active').eq('id', userId).maybeSingle(),
  ])
  const role = (m as { role?: string } | null)?.role ?? null
  const active = (p as { is_active?: boolean | null } | null)?.is_active !== false
  return role && active && (CONNECT_ROLES as readonly string[]).includes(role) ? role : null
}

/** The person approved: a connection and a one-time code for it. */
export async function approve(input: {
  userId: string; orgId: string; client: OAuthClient; scope: Scope
  redirectUri: string; codeChallenge: string; resource: string | null
}): Promise<string> {
  const { data: conn, error } = await db().from('mcp_connections').insert({
    org_id: input.orgId, user_id: input.userId, client_id: input.client.client_id,
    client_name: input.client.client_name, scope: input.scope,
  }).select('id').single()
  if (error || !conn) throw new Error(error?.message ?? 'could not create the connection')
  const code = newToken()
  const { error: codeErr } = await db().from('mcp_oauth_codes').insert({
    code_hash: hashToken(code), connection_id: conn.id, redirect_uri: input.redirectUri,
    code_challenge: input.codeChallenge, resource: input.resource, expires_at: inSeconds(CODE_SECONDS),
  })
  if (codeErr) throw new Error(codeErr.message)
  return code
}

export interface IssuedTokens { access_token: string; refresh_token: string; expires_in: number; scope: string; token_type: 'Bearer' }

async function issue(connectionId: string, scope: string, resource: string | null): Promise<IssuedTokens> {
  const access = newToken()
  const refresh = newToken()
  const { error } = await db().from('mcp_oauth_tokens').insert([
    { token_hash: hashToken(access), kind: 'access', connection_id: connectionId, resource, expires_at: inSeconds(ACCESS_TOKEN_SECONDS) },
    { token_hash: hashToken(refresh), kind: 'refresh', connection_id: connectionId, resource, expires_at: inSeconds(REFRESH_TOKEN_SECONDS) },
  ])
  if (error) throw new Error(error.message)
  return { access_token: access, refresh_token: refresh, expires_in: ACCESS_TOKEN_SECONDS, scope, token_type: 'Bearer' }
}

export type TokenError = 'invalid_grant' | 'invalid_client' | 'invalid_request'

/** authorization_code → tokens. The code is single-use; reusing one ends the
 *  whole connection (it was stolen or replayed). */
export async function exchangeCode(input: {
  code: string; clientId: string; redirectUri: string; codeVerifier: unknown; resource: string | null
}): Promise<IssuedTokens | TokenError> {
  const { data: row } = await db().from('mcp_oauth_codes')
    .select('code_hash, connection_id, redirect_uri, code_challenge, resource, expires_at, used_at, mcp_connections(client_id, scope, revoked_at, user_id, org_id)')
    .eq('code_hash', hashToken(input.code)).maybeSingle()
  if (!row) return 'invalid_grant'
  const conn = row.mcp_connections as unknown as { client_id: string; scope: string; revoked_at: string | null; user_id: string; org_id: string } | null
  if (row.used_at) {
    await revokeConnection(row.connection_id)
    return 'invalid_grant'
  }
  if (!conn || conn.revoked_at || conn.client_id !== input.clientId) return 'invalid_grant'
  if (new Date(row.expires_at).getTime() < Date.now()) return 'invalid_grant'
  if (row.redirect_uri !== input.redirectUri) return 'invalid_grant'
  if (!pkceMatches(input.codeVerifier, row.code_challenge)) return 'invalid_grant'
  if (input.resource && row.resource && input.resource !== row.resource) return 'invalid_grant'
  const { data: claimed } = await db().from('mcp_oauth_codes').update({ used_at: new Date().toISOString() })
    .eq('code_hash', row.code_hash).is('used_at', null).select('code_hash')
  if (!claimed?.length) return 'invalid_grant'
  if (!(await connectableRole(conn.user_id, conn.org_id))) return 'invalid_grant'
  return issue(row.connection_id, conn.scope, row.resource)
}

/** refresh_token → new tokens; the old refresh token is spent (rotation).
 *  A spent one presented again ends the connection. */
export async function refresh(input: { refreshToken: string; clientId: string }): Promise<IssuedTokens | TokenError> {
  const { data: row } = await db().from('mcp_oauth_tokens')
    .select('id, connection_id, resource, expires_at, revoked_at, kind, mcp_connections(client_id, scope, revoked_at, user_id, org_id)')
    .eq('token_hash', hashToken(input.refreshToken)).eq('kind', 'refresh').maybeSingle()
  if (!row) return 'invalid_grant'
  const conn = row.mcp_connections as unknown as { client_id: string; scope: string; revoked_at: string | null; user_id: string; org_id: string } | null
  if (row.revoked_at) {
    await revokeConnection(row.connection_id)
    return 'invalid_grant'
  }
  if (!conn || conn.revoked_at || conn.client_id !== input.clientId) return 'invalid_grant'
  if (new Date(row.expires_at).getTime() < Date.now()) return 'invalid_grant'
  if (!(await connectableRole(conn.user_id, conn.org_id))) return 'invalid_grant'
  await db().from('mcp_oauth_tokens').update({ revoked_at: new Date().toISOString() }).eq('id', row.id)
  return issue(row.connection_id, conn.scope, row.resource)
}

export interface McpCaller {
  connectionId: string
  userId: string
  orgId: string
  role: string
  scope: Scope
  clientName: string | null
}

/** The person behind an access token, or null (unknown, expired, revoked,
 *  wrong audience, or the person may no longer connect). */
export async function callerForToken(token: string, resource: string): Promise<McpCaller | null> {
  if (!token || token.length > 200) return null
  const { data: row } = await db().from('mcp_oauth_tokens')
    .select('connection_id, resource, expires_at, revoked_at, mcp_connections(user_id, org_id, scope, client_name, revoked_at)')
    .eq('token_hash', hashToken(token)).eq('kind', 'access').maybeSingle()
  if (!row || row.revoked_at || new Date(row.expires_at).getTime() < Date.now()) return null
  if (row.resource && row.resource !== resource) return null
  const conn = row.mcp_connections as unknown as { user_id: string; org_id: string; scope: Scope; client_name: string | null; revoked_at: string | null } | null
  if (!conn || conn.revoked_at) return null
  const role = await connectableRole(conn.user_id, conn.org_id)
  if (!role) return null
  void db().from('mcp_connections').update({ last_used_at: new Date().toISOString() }).eq('id', row.connection_id)
  return { connectionId: row.connection_id, userId: conn.user_id, orgId: conn.org_id, role, scope: conn.scope, clientName: conn.client_name }
}

/** End a connection and every token it issued. */
export async function revokeConnection(connectionId: string): Promise<void> {
  const now = new Date().toISOString()
  await db().from('mcp_connections').update({ revoked_at: now }).eq('id', connectionId).is('revoked_at', null)
  await db().from('mcp_oauth_tokens').update({ revoked_at: now }).eq('connection_id', connectionId).is('revoked_at', null)
}

/** RFC 7009: revoke the token's connection, if the token is ours. */
export async function revokeByToken(token: string): Promise<void> {
  const { data } = await db().from('mcp_oauth_tokens').select('connection_id').eq('token_hash', hashToken(token)).maybeSingle()
  if (data?.connection_id) await revokeConnection(data.connection_id)
}
