// RFC 8414 — where an AI assistant's connector learns how to sign in here
// (lib/mcp/oauth). Public, cacheable, no data.
import { NextRequest, NextResponse } from 'next/server'
import { authorizationServerMetadata, publicOrigin } from '@/lib/mcp/oauth'

export const dynamic = 'force-dynamic'

export function GET(request: NextRequest) {
  const origin = publicOrigin(request.headers)
  if (!origin) return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  return NextResponse.json(authorizationServerMetadata(origin), { headers: { 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' } })
}
