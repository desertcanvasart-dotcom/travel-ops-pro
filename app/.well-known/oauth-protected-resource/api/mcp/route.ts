// RFC 9728 §3.1 — the same document at the path-suffixed address a client
// may build from the resource URL (/api/mcp).
import { NextRequest, NextResponse } from 'next/server'
import { protectedResourceMetadata, publicOrigin } from '@/lib/mcp/oauth'

export const dynamic = 'force-dynamic'

export function GET(request: NextRequest) {
  const origin = publicOrigin(request.headers)
  if (!origin) return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  return NextResponse.json(protectedResourceMetadata(origin), { headers: { 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' } })
}
