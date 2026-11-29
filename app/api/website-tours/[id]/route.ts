// ============================================
// API: /api/website-tours/[id] — one website tour, and what changed
// ============================================
// GET    managers: the tour as last read, and the before → after of its last
//        change, day by day (lib/website/tour-itinerary diffItinerary).
// PATCH  managers: { change_seen: true } — staff have looked at the change.
import { NextRequest, NextResponse } from 'next/server'
import { getCurrentOrgId, noOrgResponse, requireRole } from '@/lib/auth/current-org'
import { createServerClient } from '@/lib/supabase-server'
import { diffItinerary } from '@/lib/website/tour-itinerary'
import type { StoredContent } from '@/lib/website/tours-round'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireRole(['admin', 'manager'])
  if (denied) return denied
  const orgId = await getCurrentOrgId()
  if (!orgId) return noOrgResponse()
  const { id } = await params
  const db = createServerClient()
  const { data, error } = await db
    .from('website_tours')
    .select('id, tour_code, page_id, page_url, title, withdrawn, listed, content, previous_content, changed_at, change_seen, read_error, read_failed_at, problems, last_read_at, first_seen_at')
    .eq('org_id', orgId)
    .eq('id', id)
    .maybeSingle()
  if (error) return NextResponse.json({ success: false, error: 'Could not load the tour' }, { status: 500 })
  if (!data) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 })
  const content = data.content as StoredContent | null
  const previous = data.previous_content as StoredContent | null
  const change = content && previous ? diffItinerary(previous, content) : null
  return NextResponse.json({ success: true, tour: { ...data, change } })
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireRole(['admin', 'manager'])
  if (denied) return denied
  const orgId = await getCurrentOrgId()
  if (!orgId) return noOrgResponse()
  const { id } = await params
  const body = await req.json().catch(() => ({}))
  if (body?.change_seen !== true) return NextResponse.json({ success: false, error: 'Nothing to update' }, { status: 400 })
  const db = createServerClient()
  const { error } = await db.from('website_tours').update({ change_seen: true, updated_at: new Date().toISOString() }).eq('org_id', orgId).eq('id', id)
  if (error) return NextResponse.json({ success: false, error: 'Could not save' }, { status: 500 })
  return NextResponse.json({ success: true })
}
