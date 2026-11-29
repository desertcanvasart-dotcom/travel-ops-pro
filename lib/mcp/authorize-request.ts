// ============================================
// An OAuth authorization request, checked — shared by the approval page and
// its POST (lib/mcp)
// ============================================
// Two kinds of failure, kept apart as OAuth requires: when the client or its
// redirect address cannot be trusted, NOTHING is redirected — the person sees
// the error here. Anything else goes back to the (verified) redirect address
// as ?error=…&state=….

import { grantedScope, resourceOk, type Scope } from '@/lib/mcp/oauth'
import { getClient, type OAuthClient } from '@/lib/mcp/store'

export interface AuthorizeParams {
  response_type?: string
  client_id?: string
  redirect_uri?: string
  code_challenge?: string
  code_challenge_method?: string
  state?: string
  scope?: string
  resource?: string
}

export type CheckedRequest =
  | { ok: true; client: OAuthClient; redirectUri: string; codeChallenge: string; state: string | null; scope: Scope; resource: string | null }
  | { ok: false; showHere: string }
  | { ok: false; redirect: string }

export function errorRedirect(redirectUri: string, error: string, state: string | null, description?: string): string {
  const u = new URL(redirectUri)
  u.searchParams.set('error', error)
  if (description) u.searchParams.set('error_description', description)
  if (state) u.searchParams.set('state', state)
  return u.toString()
}

export async function checkAuthorizeRequest(p: AuthorizeParams, origin: string): Promise<CheckedRequest> {
  const client = await getClient(p.client_id ?? '')
  if (!client) return { ok: false, showHere: 'This app is not registered with the system. Remove the connector and add it again.' }
  const redirectUri = p.redirect_uri ?? ''
  if (!client.redirect_uris.includes(redirectUri)) return { ok: false, showHere: 'The app asked to return to an address it did not register.' }
  const state = typeof p.state === 'string' && p.state ? p.state.slice(0, 500) : null
  if (p.response_type !== 'code') return { ok: false, redirect: errorRedirect(redirectUri, 'unsupported_response_type', state) }
  if (!p.code_challenge || p.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge)) {
    return { ok: false, redirect: errorRedirect(redirectUri, 'invalid_request', state, 'PKCE with S256 is required.') }
  }
  if (!resourceOk(p.resource, origin)) return { ok: false, redirect: errorRedirect(redirectUri, 'invalid_target', state) }
  return {
    ok: true, client, redirectUri, codeChallenge: p.code_challenge, state,
    scope: grantedScope(p.scope), resource: p.resource ? `${origin}/api/mcp` : null,
  }
}
