// RFC 9728 — what the MCP endpoint (/api/mcp) is and who issues its tokens
// (lib/mcp/oauth). Public, cacheable, no data.
import { NextRequest, NextResponse } from 'next/server'
import { protectedResourceMetadata, publicOrigin } from '@/lib/mcp/oauth'

export const dynamic = 'force-dynamic'

export function GET(request: NextRequest) {
  const origin = publicOrigin(request.headers)
  if (!origin) return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  return NextResponse.json(protectedResourceMetadata(origin), { headers: { 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' } })
}
