// POST /api/oauth/revoke — RFC 7009: a client gives up a token; its whole
// connection ends (lib/mcp/store). Always 200, as the RFC asks.
import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit, getClientIdentifier, rateLimitResponse } from '@/lib/rate-limit'
import { revokeByToken } from '@/lib/mcp/store'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const rate = checkRateLimit(getClientIdentifier(request), 'mcpOAuth')
  if (!rate.success) return rateLimitResponse(rate)
  const form = await request.formData().catch(() => null)
  const token = form?.get('token')
  if (typeof token === 'string' && token) await revokeByToken(token)
  return new NextResponse(null, { status: 200 })
}
