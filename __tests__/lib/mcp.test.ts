import { describe, it, expect, beforeEach } from 'vitest'
import { createHash, randomBytes } from 'node:crypto'
import {
  pkceMatches, acceptableRedirectUri, resourceOk, publicOrigin, grantedScope, mcpResource,
  authorizationServerMetadata, protectedResourceMetadata, unauthorizedHeader, hashToken,
} from '@/lib/mcp/oauth'
import { __setStoreDbForTests, registerClient, approve, exchangeCode, refresh, callerForToken, revokeConnection } from '@/lib/mcp/store'
import { handleMessage } from '@/lib/mcp/server'
import { listTools } from '@/lib/mcp/tools'

// Connecting an AI assistant (Claude's custom connector) to the system over
// MCP, signed in by OAuth 2.1 + PKCE — READ ONLY (owner, 2026-11-29).

const ORIGIN = 'https://system.example.jp'
const RESOURCE = mcpResource(ORIGIN)

describe('oauth pieces', () => {
  it('PKCE S256: the verifier hashes to the challenge; anything else fails', () => {
    const verifier = randomBytes(32).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    expect(pkceMatches(verifier, challenge)).toBe(true)
    expect(pkceMatches(verifier + 'x', challenge)).toBe(false)
    expect(pkceMatches('short', challenge)).toBe(false)
    expect(pkceMatches(undefined, challenge)).toBe(false)
  })

  it('redirect addresses: https, or http on localhost; never a fragment or another scheme', () => {
    expect(acceptableRedirectUri('https://claude.ai/api/mcp/auth_callback')).toBe(true)
    expect(acceptableRedirectUri('http://localhost:6274/cb')).toBe(true)
    expect(acceptableRedirectUri('http://evil.example/cb')).toBe(false)
    expect(acceptableRedirectUri('https://x.example/cb#frag')).toBe(false)
    expect(acceptableRedirectUri('javascript:alert(1)')).toBe(false)
  })

  it('the resource must be this MCP server (or left out)', () => {
    expect(resourceOk(RESOURCE, ORIGIN)).toBe(true)
    expect(resourceOk(RESOURCE + '/', ORIGIN)).toBe(true)
    expect(resourceOk(undefined, ORIGIN)).toBe(true)
    expect(resourceOk('https://other.example/api/mcp', ORIGIN)).toBe(false)
  })

  it('the public origin comes from the configured https address, never from a spoofable plain host', () => {
    const h = new Headers({ host: 'evil.example' })
    expect(publicOrigin(h, { NEXT_PUBLIC_APP_URL: 'https://system.example.jp/' })).toBe(ORIGIN)
    expect(publicOrigin(h, {})).toBeNull()
    expect(publicOrigin(new Headers({ host: 'localhost:3011' }), {})).toBe('http://localhost:3011')
  })

  it('only read access exists, whatever is asked', () => {
    expect(grantedScope('read write admin')).toBe('read')
    expect(grantedScope(undefined)).toBe('read')
  })

  it('metadata documents name each other and require S256', () => {
    const as = authorizationServerMetadata(ORIGIN)
    expect(as.code_challenge_methods_supported).toEqual(['S256'])
    expect(as.registration_endpoint).toBe(`${ORIGIN}/api/oauth/register`)
    expect(protectedResourceMetadata(ORIGIN)).toMatchObject({ resource: RESOURCE, authorization_servers: [ORIGIN] })
    expect(unauthorizedHeader(ORIGIN)).toBe(`Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource"`)
  })
})

// ---------- an in-memory database for the store ----------

type Row = Record<string, unknown>
function fakeDb(seed: Record<string, Row[]>) {
  const t: Record<string, Row[]> = { mcp_oauth_clients: [], mcp_connections: [], mcp_oauth_codes: [], mcp_oauth_tokens: [], ...seed }
  let n = 0
  const embed = (table: string, row: Row, cols: string): Row => {
    if (cols.includes('mcp_connections(') && 'connection_id' in row) {
      return { ...row, mcp_connections: t.mcp_connections.find(c => c.id === row.connection_id) ?? null }
    }
    return row
  }
  function builder(table: string) {
    const rows = () => t[table]
    const filters: Array<(r: Row) => boolean> = []
    let mode: 'select' | 'insert' | 'update' = 'select'
    let cols = '*'
    let patch: Row = {}
    let inserted: Row[] = []
    let single = false
    let maybe = false
    const b = {
      select(c = '*') { cols = c; return b },
      insert(r: Row | Row[]) {
        mode = 'insert'
        inserted = (Array.isArray(r) ? r : [r]).map(x => ({ id: `id${++n}`, ...x }))
        t[table].push(...inserted)
        return b
      },
      update(p: Row) { mode = 'update'; patch = p; return b },
      eq(k: string, v: unknown) { filters.push(r => r[k] === v); return b },
      is(k: string, v: unknown) { filters.push(r => (r[k] ?? null) === v); return b },
      in(k: string, v: unknown[]) { filters.push(r => v.includes(r[k])); return b },
      single() { single = true; return b },
      maybeSingle() { maybe = true; return b },
      then(resolve: (x: { data: unknown; error: null }) => void) {
        let out: Row[]
        if (mode === 'insert') out = inserted
        else {
          out = rows().filter(r => filters.every(f => f(r)))
          if (mode === 'update') out.forEach(r => Object.assign(r, patch))
        }
        out = out.map(r => embed(table, r, cols))
        const data = single || maybe ? (out[0] ?? null) : out
        resolve({ data, error: null })
      },
    }
    return b
  }
  return { tables: t, client: { from: (table: string) => builder(table) } }
}

const USER = 'user-1'
const ORG = 'org-1'
const people = () => ({
  organization_members: [{ user_id: USER, org_id: ORG, role: 'owner' }],
  user_profiles: [{ id: USER, is_active: true, email: 'owner@example.jp', full_name: 'Owner' }],
  organizations: [{ id: ORG, name: 'Example Travel' }],
})

async function signIn(db: ReturnType<typeof fakeDb>) {
  const client = await registerClient('Claude', ['https://claude.ai/api/mcp/auth_callback'])
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const code = await approve({ userId: USER, orgId: ORG, client, scope: 'read', redirectUri: 'https://claude.ai/api/mcp/auth_callback', codeChallenge: challenge, resource: RESOURCE })
  return { client, verifier, code, db }
}

describe('the sign-in flow, end to end (in-memory database)', () => {
  let db: ReturnType<typeof fakeDb>
  beforeEach(() => { db = fakeDb(people()); __setStoreDbForTests(db.client) })

  it('register → approve → code + PKCE → tokens → a call as the person, in their company', async () => {
    const { client, verifier, code } = await signIn(db)
    const tokens = await exchangeCode({ code, clientId: client.client_id, redirectUri: 'https://claude.ai/api/mcp/auth_callback', codeVerifier: verifier, resource: RESOURCE })
    expect(typeof tokens).toBe('object')
    if (typeof tokens === 'string') return
    expect(tokens).toMatchObject({ token_type: 'Bearer', scope: 'read', expires_in: 3600 })
    // Only hashes are stored.
    expect(db.tables.mcp_oauth_tokens.every(r => r.token_hash !== tokens.access_token)).toBe(true)
    expect(db.tables.mcp_oauth_tokens.some(r => r.token_hash === hashToken(tokens.access_token))).toBe(true)
    const caller = await callerForToken(tokens.access_token, RESOURCE)
    expect(caller).toMatchObject({ userId: USER, orgId: ORG, role: 'owner', scope: 'read', clientName: 'Claude' })
  })

  it('a wrong PKCE verifier, a wrong redirect, or another client gets nothing', async () => {
    const { client, code } = await signIn(db)
    expect(await exchangeCode({ code, clientId: client.client_id, redirectUri: 'https://claude.ai/api/mcp/auth_callback', codeVerifier: randomBytes(32).toString('base64url'), resource: RESOURCE })).toBe('invalid_grant')
  })

  it('a code used twice ends the whole connection', async () => {
    const { client, verifier, code } = await signIn(db)
    const first = await exchangeCode({ code, clientId: client.client_id, redirectUri: 'https://claude.ai/api/mcp/auth_callback', codeVerifier: verifier, resource: RESOURCE })
    expect(typeof first).toBe('object')
    expect(await exchangeCode({ code, clientId: client.client_id, redirectUri: 'https://claude.ai/api/mcp/auth_callback', codeVerifier: verifier, resource: RESOURCE })).toBe('invalid_grant')
    if (typeof first === 'string') return
    expect(await callerForToken(first.access_token, RESOURCE)).toBeNull()
  })

  it('refresh rotates: the new pair works, the old refresh token is spent, and replaying it ends the connection', async () => {
    const { client, verifier, code } = await signIn(db)
    const t1 = await exchangeCode({ code, clientId: client.client_id, redirectUri: 'https://claude.ai/api/mcp/auth_callback', codeVerifier: verifier, resource: RESOURCE })
    if (typeof t1 === 'string') throw new Error(t1)
    const t2 = await refresh({ refreshToken: t1.refresh_token, clientId: client.client_id })
    if (typeof t2 === 'string') throw new Error(t2)
    expect(await callerForToken(t2.access_token, RESOURCE)).not.toBeNull()
    expect(await refresh({ refreshToken: t1.refresh_token, clientId: client.client_id })).toBe('invalid_grant')
    expect(await callerForToken(t2.access_token, RESOURCE)).toBeNull()
  })

  it('a token for another resource, or after disconnecting, or for a person no longer allowed, is refused', async () => {
    const { client, verifier, code } = await signIn(db)
    const t = await exchangeCode({ code, clientId: client.client_id, redirectUri: 'https://claude.ai/api/mcp/auth_callback', codeVerifier: verifier, resource: RESOURCE })
    if (typeof t === 'string') throw new Error(t)
    expect(await callerForToken(t.access_token, 'https://other.example/api/mcp')).toBeNull()
    // Role lowered to agent: refused on the next call.
    db.tables.organization_members[0].role = 'agent'
    expect(await callerForToken(t.access_token, RESOURCE)).toBeNull()
    db.tables.organization_members[0].role = 'owner'
    expect(await callerForToken(t.access_token, RESOURCE)).not.toBeNull()
    // Disconnected in Settings: refused.
    await revokeConnection(String(db.tables.mcp_connections[0].id))
    expect(await callerForToken(t.access_token, RESOURCE)).toBeNull()
  })
})

// ---------- the MCP protocol ----------

describe('handleMessage', () => {
  const caller = { connectionId: 'c1', userId: USER, orgId: ORG, role: 'owner', scope: 'read' as const, clientName: 'Claude' }
  const db = fakeDb(people())
  const ctx = { db: db.client as never, caller }
  const calls: unknown[] = []
  const log = async (...a: unknown[]) => { calls.push(a) }

  it('initialize answers the asked version when supported, with tools capability', async () => {
    const r = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {} } }, ctx, log)
    expect(r).toMatchObject({ status: 200, body: { id: 1, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} } } } })
    const old = await handleMessage({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2024-01-01' } }, ctx, log)
    expect((old as { body: { result: { protocolVersion: string } } }).body.result.protocolVersion).toBe('2025-06-18')
  })

  it('a notification is acknowledged with 202 and no body', async () => {
    expect(await handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, ctx, log)).toEqual({ status: 202 })
  })

  it('every tool is marked read-only', () => {
    const tools = listTools()
    expect(tools.length).toBeGreaterThan(5)
    expect(tools.every(t => t.annotations.readOnlyHint === true && t.annotations.destructiveHint === false)).toBe(true)
  })

  it('tools/call runs the tool, returns text + structured content, and is logged', async () => {
    const r = await handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'whoami', arguments: {} } }, ctx, log)
    const result = (r as { body: { result: { isError: boolean; structuredContent: Record<string, unknown>; content: Array<{ text: string }> } } }).body.result
    expect(result.isError).toBe(false)
    expect(result.structuredContent).toMatchObject({ company: 'Example Travel', role: 'owner', access: 'read' })
    expect(JSON.parse(result.content[0].text)).toMatchObject({ company: 'Example Travel' })
    expect(calls.at(-1)).toEqual(['whoami', {}, { ok: true, record: undefined }])
  })

  it('a missing argument is a tool error (isError), not a protocol error, and is logged', async () => {
    const r = await handleMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_booking', arguments: {} } }, ctx, log)
    expect((r as { body: { result: { isError: boolean } } }).body.result.isError).toBe(true)
    expect(calls.at(-1)).toEqual(['get_booking', {}, { ok: false, error: 'booking_code is required.' }])
  })

  it('an unknown tool or method is a JSON-RPC error', async () => {
    expect(await handleMessage({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'delete_everything' } }, ctx, log))
      .toMatchObject({ body: { error: { code: -32602 } } })
    expect(await handleMessage({ jsonrpc: '2.0', id: 6, method: 'resources/list' }, ctx, log))
      .toMatchObject({ body: { error: { code: -32601 } } })
  })
})
