import { NextRequest, NextResponse } from 'next/server'
import { clientIp } from '@/lib/client-ip'

// ============================================
// RATE LIMITING UTILITY
// ============================================

interface RateLimitRecord {
  count: number
  resetTime: number
}

// In-memory store. L6: this is BEST-EFFORT, SINGLE-INSTANCE only — on
// Vercel/serverless deployments each cold-started Lambda holds its own Map,
// so a 5-attempts/5-min auth limit is NOT shared across instances. To get
// real multi-instance protection, back this with Upstash/Redis. Treat the
// current implementation as a coarse hot-reload guard, not a security
// boundary on its own.
const rateLimitStore = new Map<string, RateLimitRecord>()

// L6: only register the cleanup timer on Node.js runtimes (edge runtime
// reclaims memory differently and doesn't always expose setInterval). Call
// .unref() so the handle doesn't keep a serverless process alive past its
// real work.
declare const EdgeRuntime: unknown
const isEdge = typeof EdgeRuntime !== 'undefined'
if (!isEdge && typeof setInterval === 'function') {
  const cleanupHandle = setInterval(() => {
    const now = Date.now()
    for (const [key, record] of rateLimitStore.entries()) {
      if (now > record.resetTime) {
        rateLimitStore.delete(key)
      }
    }
  }, 5 * 60 * 1000)
  if (typeof (cleanupHandle as any).unref === 'function') {
    (cleanupHandle as any).unref()
  }
}

// ============================================
// RATE LIMIT CONFIGURATIONS
// ============================================

export const RATE_LIMITS = {
  // General API calls
  api: {
    limit: 100,        // requests
    windowMs: 60000,   // per minute
  },
  // Authentication attempts
  auth: {
    limit: 5,          // attempts
    windowMs: 300000,  // per 5 minutes
  },
  // File uploads
  upload: {
    limit: 10,         // uploads
    windowMs: 3600000, // per hour
  },
  // Email sending
  email: {
    limit: 20,         // emails
    windowMs: 3600000, // per hour
  },
  // Expensive operations (reports, exports)
  heavy: {
    limit: 5,          // requests
    windowMs: 60000,   // per minute
  },
  // Invitations
  invitation: {
    limit: 10,         // invites
    windowMs: 3600000, // per hour
  },
  // The traveller's own page. Unauthenticated by design — the visitor is a
  // customer, not a user — so it is the one write path with no session behind
  // it. Generous enough that filling a form field by field never trips it,
  // tight enough that the endpoint is not a useful thing to hammer.
  portal: {
    limit: 60,         // requests
    windowMs: 60000,   // per minute
  },
  // The public order form (/order → /api/public/order-form). One submit is
  // one order; a customer correcting a typo resubmits two or three times.
  // Anything past a handful in ten minutes is a script, not a traveller.
  orderForm: {
    limit: 5,          // submits
    windowMs: 600000,  // per 10 minutes
  },
  // The MCP connector's sign-in endpoints (client registration, tokens):
  // public by nature, so held to a modest pace per client address.
  mcpOAuth: {
    limit: 30,
    windowMs: 60 * 1000,
  },
  // The MCP endpoint itself — an assistant may make several calls a minute.
  mcp: {
    limit: 120,
    windowMs: 60 * 1000,
  },
  // The order form's look-up of the website page it was opened from
  // (/api/public/website-page). One per page load and per cart line; each
  // miss in its cache costs the website one fetch, so a script gets cut off.
  websitePage: {
    limit: 30,         // look-ups
    windowMs: 60000,   // per minute
  },
  // The traveller's trip chat on the share page. Several short lines in a
  // minute is a conversation, and a hotel's shared IP can carry several
  // travellers; the per-trip hourly cap in the route is the real flood control.
  chat: {
    limit: 20,         // messages
    windowMs: 60000,   // per minute
  },
}

// ============================================
// CORE RATE LIMIT FUNCTION
// ============================================

export interface RateLimitResult {
  success: boolean
  limit: number
  remaining: number
  resetTime: number
}

export function checkRateLimit(
  identifier: string,
  type: keyof typeof RATE_LIMITS = 'api'
): RateLimitResult {
  const config = RATE_LIMITS[type]
  const key = `${type}:${identifier}`
  const now = Date.now()
  
  const record = rateLimitStore.get(key)
  
  // First request or window expired
  if (!record || now > record.resetTime) {
    const resetTime = now + config.windowMs
    rateLimitStore.set(key, { count: 1, resetTime })
    return {
      success: true,
      limit: config.limit,
      remaining: config.limit - 1,
      resetTime,
    }
  }
  
  // Within window, check limit
  if (record.count >= config.limit) {
    return {
      success: false,
      limit: config.limit,
      remaining: 0,
      resetTime: record.resetTime,
    }
  }
  
  // Increment count
  record.count++
  return {
    success: true,
    limit: config.limit,
    remaining: config.limit - record.count,
    resetTime: record.resetTime,
  }
}

// ============================================
// HELPER TO GET CLIENT IDENTIFIER
// ============================================

export function getClientIdentifier(request: NextRequest): string {
  // See lib/client-ip.ts for which header is trusted and why.
  return clientIp(request.headers) ?? 'unknown'
}

// ============================================
// RATE LIMIT RESPONSE HELPER
// ============================================

export function rateLimitResponse(result: RateLimitResult): NextResponse {
  const retryAfter = Math.ceil((result.resetTime - Date.now()) / 1000)
  
  return NextResponse.json(
    {
      success: false,
      error: 'Too many requests. Please try again later.',
      retryAfter,
    },
    {
      status: 429,
      headers: {
        'X-RateLimit-Limit': result.limit.toString(),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': result.resetTime.toString(),
        'Retry-After': retryAfter.toString(),
      },
    }
  )
}

// ============================================
// MIDDLEWARE HELPER
// ============================================

export function withRateLimit(
  type: keyof typeof RATE_LIMITS = 'api'
) {
  return async function rateLimit(
    request: NextRequest,
    handler: () => Promise<NextResponse>
  ): Promise<NextResponse> {
    const identifier = getClientIdentifier(request)
    const result = checkRateLimit(identifier, type)
    
    if (!result.success) {
      return rateLimitResponse(result)
    }
    
    // Add rate limit headers to response
    const response = await handler()
    response.headers.set('X-RateLimit-Limit', result.limit.toString())
    response.headers.set('X-RateLimit-Remaining', result.remaining.toString())
    response.headers.set('X-RateLimit-Reset', result.resetTime.toString())
    
    return response
  }
}

// ============================================
// USAGE EXAMPLES
// ============================================

/*
// In API route:
import { checkRateLimit, getClientIdentifier, rateLimitResponse } from '@/lib/rate-limit'

export async function POST(request: NextRequest) {
  // Check rate limit
  const ip = getClientIdentifier(request)
  const result = checkRateLimit(ip, 'auth')
  
  if (!result.success) {
    return rateLimitResponse(result)
  }
  
  // Continue with handler...
}

// Or with wrapper:
import { withRateLimit } from '@/lib/rate-limit'

export async function POST(request: NextRequest) {
  return withRateLimit('email')(request, async () => {
    // Your email sending logic
    return NextResponse.json({ success: true })
  })
}
*/

// ============================================
// COMPOSITE RATE LIMITER (User + IP)
// ============================================

export function checkCompositeRateLimit(
  userId: string | null,
  ip: string,
  type: keyof typeof RATE_LIMITS = 'api'
): RateLimitResult {
  // Check IP-based limit (stricter)
  const ipResult = checkRateLimit(`ip:${ip}`, type)
  if (!ipResult.success) {
    return ipResult
  }
  
  // If user is authenticated, also check user-based limit (more lenient)
  if (userId) {
    const userResult = checkRateLimit(`user:${userId}`, type)
    // Return the more restrictive result
    if (!userResult.success) {
      return userResult
    }
    return userResult.remaining < ipResult.remaining ? userResult : ipResult
  }
  
  return ipResult
}